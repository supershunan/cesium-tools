import { describe, expect, it } from 'vitest';
import * as Cesium from 'cesium';
import ViewShed from '../../src/tools/visualFieldAnalysis/visualFieldAnalysis';

describe('固定地形可视域', () => {
    it('计算结果保存为地形覆盖层，不依赖浏览相机', async () => {
        const limits = Cesium.ContextLimits as unknown as {
            _minimumAliasedLineWidth: number;
            _maximumAliasedLineWidth: number;
        };
        limits._minimumAliasedLineWidth = 1;
        limits._maximumAliasedLineWidth = 1;
        const overlays: Array<Cesium.GroundPrimitive | Cesium.GroundPolylinePrimitive> = [];
        const removed: Array<Cesium.GroundPrimitive | Cesium.GroundPolylinePrimitive> = [];
        const viewer = {
            terrainProvider: new Cesium.EllipsoidTerrainProvider(),
            isDestroyed: () => {
                return false;
            },
            entities: {
                values: [],
                add: (entity: Cesium.Entity) => {
                    return entity;
                },
                remove: () => {
                    return true;
                },
            },
            scene: {
                globe: {},
                primitives: { length: 0 },
                groundPrimitives: {
                    add: (overlay: Cesium.GroundPrimitive | Cesium.GroundPolylinePrimitive) => {
                        overlays.push(overlay);
                        return overlay;
                    },
                    remove: (overlay: Cesium.GroundPrimitive | Cesium.GroundPolylinePrimitive) => {
                        removed.push(overlay);
                        return true;
                    },
                },
                requestRender: () => {
                    return undefined;
                },
            },
        } as unknown as Cesium.Viewer;
        const analysis = new ViewShed(viewer, {
            viewPosition: Cesium.Cartesian3.fromDegrees(111, 39, 10),
            viewPositionEnd: Cesium.Cartesian3.fromDegrees(111.001, 39, 10),
        });

        await analysis.finalizeTerrain();

        expect(overlays.length).toBeGreaterThan(0);
        expect(
            overlays.some((overlay) => {
                return overlay instanceof Cesium.GroundPolylinePrimitive;
            })
        ).toBe(true);
        expect(
            overlays.every((overlay) => {
                return overlay.geometryInstances.length > 0;
            })
        ).toBe(true);

        let modelPicks = 0;
        (viewer.entities.values as Cesium.Entity[]).push({ model: {} } as Cesium.Entity);
        viewer.scene.pickFromRayMostDetailed = async (ray: Cesium.Ray) => {
            modelPicks++;
            return {
                object: { primitive: {} },
                position: Cesium.Ray.getPoint(ray, 5),
            } as Awaited<ReturnType<Cesium.Scene['pickFromRayMostDetailed']>>;
        };
        await analysis.finalizeTerrain();
        expect(modelPicks).toBeGreaterThan(0);
        analysis.clear();
        expect(removed).toHaveLength(overlays.length);
    });
});
