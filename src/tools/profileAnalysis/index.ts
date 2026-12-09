import * as Cesium from 'cesium';
import { sampleTerrainProfile, type ProfileResult } from './sample';

export interface ProfileAnalysisOptions {
    /** 沿整条折线等距采样的点数，范围 2～5000，默认 200。 */
    samples?: number;
    /** 地形采样完成后返回距离、高程序列及统计值。 */
    onResult?: (result: ProfileResult) => void;
    /** 地形源不可用或采样失败时回调。 */
    onError?: (error: Error) => void;
}

/** 左键添加剖面线顶点，右键完成；也支持传入坐标直接计算。 */
export class ProfileAnalysis {
    private handler: Cesium.ScreenSpaceEventHandler;
    private positions: Cesium.Cartographic[] = [];
    /** 鼠标当前拾取点，仅用于绘制预览，不计入剖面采样。 */
    private previewPosition?: Cesium.Cartesian3;
    private line?: Cesium.Entity;
    private points: Cesium.Entity[] = [];
    private generation = 0;
    private options: ProfileAnalysisOptions = {};
    private drawing = false;

    constructor(private viewer: Cesium.Viewer) {
        this.handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    }

    active(options: ProfileAnalysisOptions = {}): void {
        this.deactivate();
        this.options = options;
        this.drawing = true;
        (this.viewer.container as HTMLElement).style.cursor = 'crosshair';
        this.handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            const ray = this.viewer.camera.getPickRay(event.position);
            const hit = ray && this.viewer.scene.globe.pick(ray, this.viewer.scene);
            if (!hit) return;
            this.positions.push(Cesium.Cartographic.fromCartesian(hit));
            this.points.push(
                this.viewer.entities.add({
                    position: hit,
                    point: {
                        pixelSize: 7,
                        color: Cesium.Color.YELLOW,
                        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                    },
                })
            );
            this.updateLine();
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this.handler.setInputAction((event: { endPosition: Cesium.Cartesian2 }) => {
            if (this.positions.length === 0) return;
            const ray = this.viewer.camera.getPickRay(event.endPosition);
            this.previewPosition =
                (ray && this.viewer.scene.globe.pick(ray, this.viewer.scene)) || undefined;
            // playground 启用按需渲染，移动鼠标后须主动请求一帧。
            this.viewer.scene.requestRender();
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        this.handler.setInputAction(() => {
            if (this.positions.length < 2) return;
            const positions = [...this.positions];
            this.stopInput();
            this.analyze(positions, this.options);
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    }

    async analyze(
        positions: readonly Cesium.Cartographic[],
        options: ProfileAnalysisOptions = {}
    ): Promise<ProfileResult | null> {
        this.stopInput();
        this.clear();
        this.options = options;
        this.drawing = false;
        this.positions = [...positions];
        this.updateLine();
        // 清除或重新分析会递增代次，避免旧采样结果覆盖新结果。
        const generation = this.generation;
        try {
            const result = await sampleTerrainProfile(
                this.viewer.terrainProvider,
                positions,
                options.samples
            );
            if (generation !== this.generation || this.viewer.isDestroyed()) return null;
            options.onResult?.(result);
            return result;
        } catch (cause) {
            if (generation !== this.generation) return null;
            const error = cause instanceof Error ? cause : new Error(String(cause));
            options.onError?.(error);
            if (!options.onError) throw error;
            return null;
        }
    }

    clear(): void {
        this.generation++;
        if (this.line) this.viewer.entities.remove(this.line);
        for (const point of this.points) this.viewer.entities.remove(point);
        this.line = undefined;
        this.previewPosition = undefined;
        this.points = [];
        this.positions = [];
        this.drawing = false;
    }

    deactivate(): void {
        this.stopInput();
        this.clear();
    }

    destroy(): void {
        this.deactivate();
        if (!this.handler.isDestroyed()) this.handler.destroy();
    }

    private stopInput(): void {
        if (this.handler.isDestroyed()) return;
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        // 停止跟随鼠标，保留已确认的顶点供最终分析使用。
        this.previewPosition = undefined;
        this.viewer.scene.requestRender();
        (this.viewer.container as HTMLElement).style.cursor = 'default';
    }

    private updateLine(): void {
        if (this.positions.length === 0) return;
        if (this.line) {
            this.viewer.scene.requestRender();
            return;
        }
        this.line = this.viewer.entities.add({
            polyline: {
                // 绘制时用普通动态折线避免每次移动都重建贴地线；完成后再贴地。
                positions: this.drawing
                    ? new Cesium.CallbackProperty(() => {
                          const points = this.positions.map((position) => {
                              return Cesium.Cartographic.toCartesian(position);
                          });
                          if (this.previewPosition) points.push(this.previewPosition);
                          // Cesium 折线至少要两个位置；首点刚落下时暂用重合点。
                          if (points.length === 1) points.push(points[0]);
                          return points;
                      }, false)
                    : this.positions.map((position) => {
                          return Cesium.Cartographic.toCartesian(position);
                      }),
                width: 3,
                material: Cesium.Color.YELLOW,
                clampToGround: !this.drawing,
            },
        });
    }
}

export { sampleTerrainProfile, computeProfileStats } from './sample';
export type { ProfileResult, ProfileSample, ProfileStats } from './sample';
