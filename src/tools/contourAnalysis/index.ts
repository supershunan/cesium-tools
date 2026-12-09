import * as Cesium from 'cesium';
import * as turf from '@turf/turf';
import { computeContourSegments, type ContourSegment, type ContourVertex } from './compute';

/** 将经纬度线段按多边形边界切开，只保留边界内的部分。 */
export function clipContourSegment(
    segment: ContourSegment,
    boundary: readonly number[][],
    mask: ReturnType<typeof turf.polygon>
): ContourSegment[] {
    const [x0, y0] = segment.start;
    const dx = segment.end[0] - x0;
    const dy = segment.end[1] - y0;
    const cuts = [0, 1];
    for (let i = 0; i < boundary.length - 1; i++) {
        const [ax, ay] = boundary[i];
        const bx = boundary[i + 1][0] - ax;
        const by = boundary[i + 1][1] - ay;
        const determinant = dx * by - dy * bx;
        if (Math.abs(determinant) < 1e-15) continue;
        const t = ((ax - x0) * by - (ay - y0) * bx) / determinant;
        const u = ((ax - x0) * dy - (ay - y0) * dx) / determinant;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((a, b) => {
        return a - b;
    });
    const inside: ContourSegment[] = [];
    for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1];
        const end = cuts[i];
        if (end - start < 1e-12) continue;
        const middle = (start + end) / 2;
        if (!turf.booleanPointInPolygon(turf.point([x0 + dx * middle, y0 + dy * middle]), mask))
            continue;
        inside.push({
            height: segment.height,
            start: [x0 + dx * start, y0 + dy * start],
            end: [x0 + dx * end, y0 + dy * end],
        });
    }
    return inside;
}

export interface ContourAnalysisOptions {
    /** 等高距，单位米，默认 10。 */
    interval?: number;
    /** 外包矩形长边的网格数，8～128，默认 64。 */
    resolution?: number;
    onResult?: (result: ContourResult) => void;
    onError?: (error: Error) => void;
}

export interface ContourResult {
    minHeight: number;
    maxHeight: number;
    interval: number;
    segments: ContourSegment[];
}

/** 左键圈选分析区，右键结束；高程仅来自当前地形源。 */
export class ContourAnalysis {
    private handler: Cesium.ScreenSpaceEventHandler;
    private positions: Cesium.Cartographic[] = [];
    private preview?: Cesium.Cartesian3;
    private outline?: Cesium.Entity;
    private overlay?: Cesium.GroundPolylinePrimitive;
    private generation = 0;
    private options: ContourAnalysisOptions = {};

    constructor(private viewer: Cesium.Viewer) {
        this.handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    }

    active(options: ContourAnalysisOptions = {}): void {
        this.deactivate();
        this.options = options;
        (this.viewer.container as HTMLElement).style.cursor = 'crosshair';
        this.handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            const point = this.pickTerrain(event.position);
            if (!point) return;
            this.positions.push(Cesium.Cartographic.fromCartesian(point));
            this.updateOutline();
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this.handler.setInputAction((event: { endPosition: Cesium.Cartesian2 }) => {
            if (!this.positions.length) return;
            this.preview = this.pickTerrain(event.endPosition);
            this.viewer.scene.requestRender();
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        this.handler.setInputAction(() => {
            if (this.positions.length < 3) return;
            const positions = [...this.positions];
            this.stopInput();
            this.analyze(positions, this.options);
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    }

    async analyze(
        positions: readonly Cesium.Cartographic[],
        options: ContourAnalysisOptions = {}
    ): Promise<ContourResult | null> {
        this.stopInput();
        this.clear();
        const generation = this.generation;
        try {
            const interval = options.interval ?? 10;
            const resolution = options.resolution ?? 64;
            if (!Number.isFinite(interval) || interval <= 0) throw new Error('等高距必须大于 0 米');
            if (!Number.isInteger(resolution) || resolution < 8 || resolution > 128) {
                throw new Error('网格密度须在 8～128 之间');
            }
            if (positions.length < 3) throw new Error('等高线分析至少需要三个顶点');
            const boundary = positions.map((point) => {
                return [
                    Cesium.Math.toDegrees(point.longitude),
                    Cesium.Math.toDegrees(point.latitude),
                ];
            });
            boundary.push([...boundary[0]]);
            const mask = turf.polygon([boundary]);
            const [west, south, east, north] = turf.bbox(mask);
            const width = new Cesium.EllipsoidGeodesic(
                Cesium.Cartographic.fromDegrees(west, south),
                Cesium.Cartographic.fromDegrees(east, south)
            ).surfaceDistance;
            const height = new Cesium.EllipsoidGeodesic(
                Cesium.Cartographic.fromDegrees(west, south),
                Cesium.Cartographic.fromDegrees(west, north)
            ).surfaceDistance;
            if (!width || !height) throw new Error('分析区域面积必须大于零');
            const columns = Math.max(2, Math.round((width / Math.max(width, height)) * resolution));
            const rows = Math.max(2, Math.round((height / Math.max(width, height)) * resolution));
            const points: Cesium.Cartographic[] = [];
            for (let y = 0; y <= rows; y++) {
                for (let x = 0; x <= columns; x++) {
                    points.push(
                        Cesium.Cartographic.fromDegrees(
                            west + ((east - west) * x) / columns,
                            south + ((north - south) * y) / rows
                        )
                    );
                }
            }
            // sampleTerrainMostDetailed 返回地形椭球高（米），不会采样影像或 3D 模型。
            const sampled = await Cesium.sampleTerrainMostDetailed(
                this.viewer.terrainProvider,
                points
            );
            if (generation !== this.generation || this.viewer.isDestroyed()) return null;
            const grid: ContourVertex[][] = [];
            for (let y = 0; y <= rows; y++) {
                const row: ContourVertex[] = [];
                for (let x = 0; x <= columns; x++) {
                    const point = sampled[y * (columns + 1) + x];
                    row.push({
                        longitude: Cesium.Math.toDegrees(point.longitude),
                        latitude: Cesium.Math.toDegrees(point.latitude),
                        height: point.height,
                    });
                }
                grid.push(row);
            }
            const heights = grid
                .flat()
                .map((point) => {
                    return point.height;
                })
                .filter(Number.isFinite);
            if (!heights.length) throw new Error('分析区域没有可用的地形高程');
            const minHeight = Math.min(...heights);
            const maxHeight = Math.max(...heights);
            if ((maxHeight - minHeight) / interval > 100) {
                throw new Error('等高线级数超过 100，请增大等高距');
            }
            // 网格三角形内插值，再按圈选边界裁切线段，避免边缘越界。
            const segments = computeContourSegments(grid, interval).flatMap((segment) => {
                return clipContourSegment(segment, boundary, mask);
            });
            if (segments.length) this.addOverlay(segments, interval);
            const result = { minHeight, maxHeight, interval, segments };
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
        if (this.outline) this.viewer.entities.remove(this.outline);
        if (this.overlay) this.viewer.scene.groundPrimitives.remove(this.overlay);
        this.outline = undefined;
        this.overlay = undefined;
        this.positions = [];
        this.preview = undefined;
    }

    deactivate(): void {
        this.stopInput();
        this.clear();
    }

    destroy(): void {
        this.deactivate();
        if (!this.handler.isDestroyed()) this.handler.destroy();
    }

    private pickTerrain(pixel: Cesium.Cartesian2): Cesium.Cartesian3 | undefined {
        const ray = this.viewer.camera.getPickRay(pixel);
        return ray ? this.viewer.scene.globe.pick(ray, this.viewer.scene) : undefined;
    }

    private updateOutline(): void {
        if (this.outline) {
            this.viewer.scene.requestRender();
            return;
        }
        this.outline = this.viewer.entities.add({
            polyline: {
                positions: new Cesium.CallbackProperty(() => {
                    const points = this.positions.map((position) => {
                        return Cesium.Cartographic.toCartesian(position);
                    });
                    if (this.preview) points.push(this.preview);
                    if (points.length === 1) points.push(points[0]);
                    return points;
                }, false),
                width: 2,
                material: Cesium.Color.CYAN,
            },
        });
    }

    private addOverlay(segments: readonly ContourSegment[], interval: number): void {
        const instances = segments.map((segment) => {
            const major = Math.round(segment.height / interval) % 5 === 0;
            return new Cesium.GeometryInstance({
                id: { height: segment.height },
                geometry: new Cesium.GroundPolylineGeometry({
                    positions: Cesium.Cartesian3.fromDegreesArray([
                        ...segment.start,
                        ...segment.end,
                    ]),
                    width: major ? 2.5 : 1.5,
                }),
                attributes: {
                    color: Cesium.ColorGeometryInstanceAttribute.fromColor(
                        major ? Cesium.Color.ORANGE : Cesium.Color.CYAN
                    ),
                },
            });
        });
        this.overlay = this.viewer.scene.groundPrimitives.add(
            new Cesium.GroundPolylinePrimitive({
                geometryInstances: instances,
                appearance: new Cesium.PolylineColorAppearance(),
            })
        );
    }

    private stopInput(): void {
        if (this.handler.isDestroyed()) return;
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
        this.preview = undefined;
        this.viewer.scene.requestRender();
        (this.viewer.container as HTMLElement).style.cursor = 'default';
    }
}

export { computeContourSegments } from './compute';
export type { ContourSegment, ContourVertex, ContourPoint } from './compute';
