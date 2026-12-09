import * as Cesium from 'cesium';
import * as turf from '@turf/turf';
import type { BBox, FeatureCollection, Polygon } from 'geojson';

/** 一个网格的中心、四角及四条边中点，顺序在采样前后保持一致。 */
const SAMPLE_COUNT = 9;
const MAX_CELLS = 10000;

export default class SlopeAspectAnalysis {
    private result: (Cesium.GroundPrimitive | Cesium.GroundPolylinePrimitive)[] = [];
    private generation = 0;

    constructor(
        private viewer: Cesium.Viewer,
        /** 网格边长，单位 km；0 为自动网格。高程只来自地形，不包含 3D Tiles 或模型。 */
        private distance: number,
        private positionAry: Cesium.Cartesian3[]
    ) {
        // 实例绑定创建时的 Viewer；代次标记阻止失效的异步结果回写。
    }

    add(): void {
        this.clear();
        const generation = this.generation;
        const boundary = this.positionAry.map((position) => {
            const point = Cesium.Cartographic.fromCartesian(position);
            return [Cesium.Math.toDegrees(point.longitude), Cesium.Math.toDegrees(point.latitude)];
        });
        if (boundary.length < 3) return;
        boundary.push([...boundary[0]]);

        const bbox: BBox = turf.bbox(turf.polygon([boundary]));
        // 默认沿外包矩形较长的一边切约 20 格，使小选区也能看到局部坡向变化。
        const widthKm = turf.distance([bbox[0], bbox[1]], [bbox[2], bbox[1]], {
            units: 'kilometers',
        });
        const heightKm = turf.distance([bbox[0], bbox[1]], [bbox[0], bbox[3]], {
            units: 'kilometers',
        });
        const cellSideKm = this.distance || Math.max(0.01, Math.max(widthKm, heightKm) / 20);
        // Turf 的 kilometers 以球面距离生成网格；高纬度仍会有投影形变。
        const grid = turf.squareGrid(bbox, cellSideKm, {
            units: 'kilometers',
            mask: turf.polygon([boundary]),
        });
        if (grid.features.length === 0) {
            // 选区宽或高不足一个网格边长时，squareGrid 不会产生单元。
            // 使用外包矩形采样；极小选区会显示一个覆盖该外包范围的单元。
            grid.features.push(turf.bboxPolygon(bbox));
        }
        if (grid.features.length > MAX_CELLS) {
            throw new Error(`坡向分析网格数量超过 ${MAX_CELLS}，请增大网格边长`);
        }
        this.sampleAndRender(grid, generation);
    }

    clear(): void {
        // 递增代次，使已发出的地形采样在返回后无法重建图层。
        this.generation++;
        for (const primitive of this.result) this.viewer.scene.groundPrimitives.remove(primitive);
        this.result = [];
    }

    private async sampleAndRender(
        grid: FeatureCollection<Polygon>,
        generation: number
    ): Promise<void> {
        const samples: Cesium.Cartographic[] = [];
        for (const feature of grid.features) {
            const ring = feature.geometry.coordinates[0];
            const corners = ring.slice(0, 4);
            const center = turf.center(feature).geometry.coordinates;
            const points = [center, ...corners];
            for (let i = 0; i < 4; i++) {
                const next = corners[(i + 1) % 4];
                points.push([(corners[i][0] + next[0]) / 2, (corners[i][1] + next[1]) / 2]);
            }
            for (const point of points)
                samples.push(Cesium.Cartographic.fromDegrees(point[0], point[1]));
        }
        try {
            // 从 terrainProvider 采样椭球高（米），原位填充；精度受地形数据 LOD 限制。
            const sampled = await Cesium.sampleTerrainMostDetailed(
                this.viewer.terrainProvider,
                samples
            );
            if (generation !== this.generation || this.viewer.isDestroyed()) return;
            const polygons: Cesium.GeometryInstance[] = [];
            const arrows: Cesium.GeometryInstance[] = [];
            for (let i = 0; i < sampled.length; i += SAMPLE_COUNT) {
                const cell = sampled.slice(i, i + SAMPLE_COUNT);
                if (
                    cell.length !== SAMPLE_COUNT ||
                    cell.some((point) => {
                        return !Number.isFinite(point.height);
                    })
                )
                    continue;
                const slope = this.fitSlope(cell);
                if (!slope) continue;
                polygons.push(this.createPolygonInstance(cell, slope.magnitude));
                if (slope.magnitude > 1e-6) arrows.push(this.createArrowInstance(cell, slope));
            }
            if (polygons.length) {
                this.result.push(
                    this.viewer.scene.groundPrimitives.add(
                        new Cesium.GroundPrimitive({
                            geometryInstances: polygons,
                            classificationType: Cesium.ClassificationType.TERRAIN,
                            appearance: new Cesium.PerInstanceColorAppearance({
                                translucent: true,
                                closed: false,
                            }),
                        })
                    )
                );
            }
            if (arrows.length) {
                this.result.push(
                    this.viewer.scene.groundPrimitives.add(
                        new Cesium.GroundPolylinePrimitive({
                            geometryInstances: arrows,
                            appearance: new Cesium.PolylineMaterialAppearance({
                                material: Cesium.Material.fromType('PolylineArrow', {
                                    color: Cesium.Color.YELLOW.withAlpha(0.8),
                                }),
                            }),
                        })
                    )
                );
            }
        } catch (error) {
            if (generation === this.generation) {
                // 异步采样没有同步返回值，保留错误信息供调用方排查地形源。
                // eslint-disable-next-line no-console
                console.error('坡向地形采样失败', error);
            }
        }
    }

    private fitSlope(
        cell: Cesium.Cartographic[]
    ): { east: number; north: number; magnitude: number } | null {
        const origin = Cesium.Cartographic.toCartesian(cell[0]);
        const inverse = Cesium.Matrix4.inverseTransformation(
            Cesium.Transforms.eastNorthUpToFixedFrame(origin),
            new Cesium.Matrix4()
        );
        // 以中心点为零点，最小二乘拟合 Δh = east*x + north*y；负梯度为最大下降方向。
        let xx = 0,
            xy = 0,
            yy = 0,
            xz = 0,
            yz = 0;
        for (const point of cell.slice(1)) {
            const local = Cesium.Matrix4.multiplyByPoint(
                inverse,
                Cesium.Cartographic.toCartesian(point),
                new Cesium.Cartesian3()
            );
            const dz = point.height - cell[0].height;
            xx += local.x * local.x;
            xy += local.x * local.y;
            yy += local.y * local.y;
            xz += local.x * dz;
            yz += local.y * dz;
        }
        const determinant = xx * yy - xy * xy;
        if (Math.abs(determinant) < 1e-12) return null;
        const east = (xz * yy - yz * xy) / determinant;
        const north = (yz * xx - xz * xy) / determinant;
        return { east, north, magnitude: Math.hypot(east, north) };
    }

    private createPolygonInstance(
        cell: Cesium.Cartographic[],
        slope: number
    ): Cesium.GeometryInstance {
        const corners = cell.slice(1, 5);
        const longitudes = corners.map((point) => {
            return point.longitude;
        });
        const latitudes = corners.map((point) => {
            return point.latitude;
        });
        return new Cesium.GeometryInstance({
            // GroundPrimitive 使用水平的经纬度矩形贴地；采样高程只参与坡度计算。
            geometry: new Cesium.RectangleGeometry({
                rectangle: new Cesium.Rectangle(
                    Math.min(...longitudes),
                    Math.min(...latitudes),
                    Math.max(...longitudes),
                    Math.max(...latitudes)
                ),
            }),
            attributes: {
                color: Cesium.ColorGeometryInstanceAttribute.fromColor(this.slopeColor(slope)),
            },
        });
    }

    private createArrowInstance(
        cell: Cesium.Cartographic[],
        slope: { east: number; north: number; magnitude: number }
    ): Cesium.GeometryInstance {
        const center = Cesium.Cartographic.toCartesian(cell[0]);
        const frame = Cesium.Transforms.eastNorthUpToFixedFrame(center);
        const span =
            Cesium.Cartesian3.distance(
                Cesium.Cartographic.toCartesian(cell[1]),
                Cesium.Cartographic.toCartesian(cell[3])
            ) / 4;
        const east = (-slope.east / slope.magnitude) * span;
        const north = (-slope.north / slope.magnitude) * span;
        const from = Cesium.Matrix4.multiplyByPoint(
            frame,
            new Cesium.Cartesian3(-east, -north, 0),
            new Cesium.Cartesian3()
        );
        const to = Cesium.Matrix4.multiplyByPoint(
            frame,
            new Cesium.Cartesian3(east, north, 0),
            new Cesium.Cartesian3()
        );
        return new Cesium.GeometryInstance({
            id: {
                type: 'SlopeAspect',
                value: slope.magnitude,
                aspect: (Cesium.Math.toDegrees(Math.atan2(-slope.east, -slope.north)) + 360) % 360,
            },
            geometry: new Cesium.GroundPolylineGeometry({ positions: [from, to], width: 20 }),
        });
    }

    private slopeColor(value: number): Cesium.Color {
        // 阈值为坡角的正切值；颜色仅表示坡度，箭头方向表示坡向。
        const thresholds = [0.0087269, 0.0349208, 0.0874887, 0.2679492, 0.7002075, 1.428148];
        const colors = [
            '#55b62b',
            '#87d32b',
            '#ccf42c',
            '#f5e92c',
            '#ff8a2b',
            '#ff542b',
            '#ff202b',
        ];
        const index = thresholds.findIndex((threshold) => {
            return value < threshold;
        });
        return Cesium.Color.fromCssColorString(
            colors[index < 0 ? colors.length - 1 : index]
        ).withAlpha(0.4);
    }
}
