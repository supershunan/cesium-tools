import * as Cesium from 'cesium';
import MouseEvent from '../mouseBase/mouseBase';
import { ToolsEventTypeEnum } from '../../enum/enum';
import { EventCallback } from '../../type/type';
import type { BearingActiveOptions } from '.';

/**
 * 两点真北方位角测量。左键选起点，移动鼠标预览，右键确定终点并退出。
 * 结果以起点当地真北为 0°，顺时针增加：东 90°、南 180°、西 270°。
 * 通过 useMeasure(viewer, Cesium).measureBearing 使用；完成时派发 cesiumToolsFxt 事件。
 */
export default class BearingMeasurement extends MouseEvent {
    /** 当前尚未完成的测量起点；右键完成或清理后置空。 */
    private start?: Cesium.Cartesian3;
    /** 已固定的点、线和标签，供 clear() 精确移除。 */
    private entities: Cesium.Entity[] = [];
    /** 本次激活的标签配置。 */
    private options?: BearingActiveOptions;
    /** 鼠标移动期间的临时箭头线。 */
    private previewLine?: Cesium.Entity;
    /** 鼠标移动期间的临时方位角标签。 */
    private previewLabel?: Cesium.Entity;
    /** 临时线的终点，由鼠标移动更新。 */
    private previewEnd?: Cesium.Cartesian3;

    constructor(viewer: Cesium.Viewer, handler: Cesium.ScreenSpaceEventHandler) {
        super(viewer, handler);
    }

    /** 开始一次测量；再次调用会移除旧结果并重新注册鼠标事件。 */
    active(options?: BearingActiveOptions): void {
        this.deactivate();
        this.options = options;
        this.registerEvents();
    }

    /** 退出工具，同时移除本工具创建的所有图形。 */
    deactivate(): void {
        this.clear();
        this.unRegisterEvents();
    }

    /** 仅清除图形和当前起点；保留已注册的鼠标事件。 */
    clear(): void {
        this.clearPreview();
        this.entities.forEach((entity) => this.viewer.entities.remove(entity));
        this.entities = [];
        this.start = undefined;
    }

    addToolsEventListener<T>(eventName: string, callback: EventCallback<T>): void {
        this.addEventListener(eventName, callback);
    }

    removeToolsEventListener<T>(eventName: string, callback?: EventCallback<T>): void {
        this.removeEventListener(eventName, callback);
    }

    /** 首次左键固定起点；后续左键不改变终点，终点由右键确定。 */
    protected leftClickEvent(): void {
        this.handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            const position = this.pickGround(event.position);
            if (!Cesium.defined(position)) return;
            if (!this.start) {
                this.start = position;
                this.addPoint(position);
                this.entities.push(
                    this.viewer.entities.add({
                        position,
                        label: {
                            text: 'N',
                            font: '14px sans-serif',
                            fillColor: Cesium.Color.YELLOW,
                            outlineColor: Cesium.Color.BLACK,
                            outlineWidth: 2,
                            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                            pixelOffset: new Cesium.Cartesian2(0, -22),
                            disableDepthTestDistance: Number.POSITIVE_INFINITY,
                        },
                    })
                );
                return;
            }
            // 起点已确定；终点只由右键确认。
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    }

    /** 右键使用当前地形拾取点完成测量；无有效终点时取消本次操作。 */
    protected rightClickEvent(): void {
        this.handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            if (!this.start) {
                this.unRegisterEvents();
                return;
            }
            const position = this.pickGround(event.position) ?? this.previewEnd;
            if (!position) {
                this.clearPreview();
                this.start = undefined;
                this.unRegisterEvents();
                return;
            }
            const bearing = this.getBearing(this.start, position);
            if (bearing === undefined) {
                this.clearPreview();
                this.start = undefined;
                this.unRegisterEvents();
                return;
            }
            this.clearPreview();
            this.addPoint(position);
            this.entities.push(
                this.viewer.entities.add({
                    polyline: {
                        positions: [this.start, position],
                        width: 2,
                        material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.CHARTREUSE),
                    },
                })
            );
            const label = this.options?.bearing;
            this.entities.push(
                this.viewer.entities.add({
                    position,
                    label: {
                        text: this.renderBearing(bearing),
                        show: label?.show !== false,
                        font: label?.font ?? '14px sans-serif',
                        fillColor: label?.fillColor ?? Cesium.Color.WHITE,
                        outlineColor: label?.outlineColor ?? Cesium.Color.BLACK,
                        outlineWidth: label?.outlineWidth ?? 2,
                        style: label?.style ?? Cesium.LabelStyle.FILL_AND_OUTLINE,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                })
            );
            this.dispatch('cesiumToolsFxt', {
                type: ToolsEventTypeEnum.bearingMeasurement,
                status: 'finished',
                bearing,
                start: this.start,
                end: position,
            });
            this.start = undefined;
            this.unRegisterEvents();
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    }

    /** 更新临时线、标签和角度；按需渲染场景需要显式 requestRender。 */
    protected mouseMoveEvent(): void {
        this.handler.setInputAction((event: { endPosition: Cesium.Cartesian2 }) => {
            if (!this.start) return;
            const position = this.pickGround(event.endPosition);
            if (!Cesium.defined(position)) return;
            const bearing = this.getBearing(this.start, position);
            if (bearing === undefined) return;
            this.previewEnd = position;
            const label = this.options?.bearing;
            if (!this.previewLine) {
                this.previewLine = this.viewer.entities.add({
                    polyline: {
                        positions: new Cesium.CallbackProperty(
                            () => [this.start!, this.previewEnd!],
                            false
                        ),
                        width: 2,
                        material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.CHARTREUSE),
                    },
                });
            }
            const text = this.renderBearing(bearing);
            if (!this.previewLabel) {
                this.previewLabel = this.viewer.entities.add({
                    position,
                    label: {
                        text,
                        show: label?.show !== false,
                        font: label?.font ?? '14px sans-serif',
                        fillColor: label?.fillColor ?? Cesium.Color.WHITE,
                        outlineColor: label?.outlineColor ?? Cesium.Color.BLACK,
                        outlineWidth: label?.outlineWidth ?? 2,
                        style: label?.style ?? Cesium.LabelStyle.FILL_AND_OUTLINE,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                });
            } else {
                this.previewLabel.position = new Cesium.ConstantPositionProperty(position);
                this.previewLabel.label!.text = new Cesium.ConstantProperty(text);
            }
            this.viewer.scene.requestRender();
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    }

    /** 移除临时实体，避免完成后预览线继续跟随鼠标。 */
    private clearPreview(): void {
        if (this.previewLine) this.viewer.entities.remove(this.previewLine);
        if (this.previewLabel) this.viewer.entities.remove(this.previewLabel);
        this.previewLine = undefined;
        this.previewLabel = undefined;
        this.previewEnd = undefined;
    }

    /** 屏幕坐标转地形表面坐标；不拾取本工具绘制的实体。 */
    private pickGround(screenPosition: Cesium.Cartesian2): Cesium.Cartesian3 | undefined {
        const ray = this.viewer.camera.getPickRay(screenPosition);
        return ray ? this.viewer.scene.globe.pick(ray, this.viewer.scene) : undefined;
    }

    /** 计算起点到终点的真北方位角（度）；两点重合时返回 undefined。 */
    private getBearing(start: Cesium.Cartesian3, end: Cesium.Cartesian3): number | undefined {
        const from = Cesium.Cartographic.fromCartesian(start);
        const to = Cesium.Cartographic.fromCartesian(end);
        const deltaLongitude = to.longitude - from.longitude;
        const east = Math.sin(deltaLongitude) * Math.cos(to.latitude);
        const north =
            Math.cos(from.latitude) * Math.sin(to.latitude) -
            Math.sin(from.latitude) * Math.cos(to.latitude) * Math.cos(deltaLongitude);
        if (Math.hypot(east, north) < 1e-12) return undefined;
        return (Cesium.Math.toDegrees(Math.atan2(east, north)) + 360) % 360;
    }

    /** 将 0～360° 方位角转成 N 35° E 形式的象限方位。 */
    private formatBearing(bearing: number): string {
        const northSouth = bearing <= 90 || bearing >= 270 ? 'N' : 'S';
        const eastWest = bearing <= 180 ? 'E' : 'W';
        const quadrantAngle =
            bearing <= 90
                ? bearing
                : bearing <= 180
                  ? 180 - bearing
                  : bearing <= 270
                    ? bearing - 180
                    : 360 - bearing;
        return `${northSouth} ${quadrantAngle.toFixed(2)}° ${eastWest}`;
    }

    /** 自定义函数优先，其次模板，最后使用默认象限方位格式。 */
    private renderBearing(bearing: number): string {
        const label = this.options?.bearing;
        return (
            label?.customRender?.(bearing) ??
            label?.template?.replace('{}', bearing.toFixed(2)) ??
            this.formatBearing(bearing)
        );
    }

    /** 绘制固定点并登记，供 clear() 移除。 */
    private addPoint(position: Cesium.Cartesian3): void {
        this.entities.push(
            this.viewer.entities.add({
                position,
                point: {
                    color: Cesium.Color.YELLOW,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 1,
                    pixelSize: 8,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
            })
        );
    }
}
