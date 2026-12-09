import * as Cesium from 'cesium';
import { useEffect, useRef, useState } from 'react';
import { analyzeRadarCoverage, type RadarSite, type RadarCoverageResult } from '@src/core';

/** Playground：左键逐个放置雷达，右键结束选点；计算基于当前 Cesium 地形。 */
export default function RadarCoveragePanel({ viewer }: { viewer: Cesium.Viewer }) {
    const [sites, setSites] = useState<RadarSite[]>([]);
    const [height, setHeight] = useState(30);
    const [range, setRange] = useState(2000);
    const [cellSize, setCellSize] = useState(250);
    const [heading, setHeading] = useState(0);
    const [fov, setFov] = useState(360);
    const [minElevation, setMinElevation] = useState(-90);
    const [maxElevation, setMaxElevation] = useState(90);
    const [result, setResult] = useState<RadarCoverageResult>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const handler = useRef<Cesium.ScreenSpaceEventHandler>();
    const markers = useRef<Cesium.Entity[]>([]);
    const points = useRef<Cesium.PointPrimitiveCollection>();
    const generation = useRef(0);

    const clearResult = () => {
        generation.current++;
        if (points.current) viewer.scene.primitives.remove(points.current);
        points.current = undefined;
        setResult(undefined);
        setBusy(false);
    };
    const stopPicking = () => {
        handler.current?.destroy();
        handler.current = undefined;
    };
    const clearAll = () => {
        stopPicking();
        clearResult();
        markers.current.forEach((entity) => {
            return viewer.entities.remove(entity);
        });
        markers.current = [];
        setSites([]);
        setError('');
    };
    useEffect(() => {
        return () => {
            // generation 是请求令牌；卸载后忽略已完成的异步计算结果。
            // eslint-disable-next-line react-hooks/exhaustive-deps
            generation.current++;
            handler.current?.destroy();
            markers.current.forEach((entity) => {
                return viewer.entities.remove(entity);
            });
            if (points.current) viewer.scene.primitives.remove(points.current);
        };
    }, [viewer]);

    const addSites = () => {
        stopPicking();
        setError('左键添加雷达，右键结束选点');
        const next = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
        handler.current = next;
        next.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            const ray = viewer.camera.getPickRay(event.position);
            const position = ray && viewer.scene.globe.pick(ray, viewer.scene);
            if (!position) return;
            const coordinate = Cesium.Cartographic.fromCartesian(position);
            const id = `雷达 ${markers.current.length + 1}`;
            const site: RadarSite = {
                id,
                longitude: Cesium.Math.toDegrees(coordinate.longitude),
                latitude: Cesium.Math.toDegrees(coordinate.latitude),
                heightMeters: height,
                rangeMeters: range,
                headingDegrees: heading,
                horizontalFovDegrees: fov,
                minElevationDegrees: minElevation,
                maxElevationDegrees: maxElevation,
            };
            markers.current.push(
                viewer.entities.add({
                    position,
                    point: {
                        pixelSize: 10,
                        color: Cesium.Color.CYAN,
                        outlineColor: Cesium.Color.BLACK,
                        outlineWidth: 2,
                    },
                    label: {
                        text: id,
                        font: '13px sans-serif',
                        pixelOffset: new Cesium.Cartesian2(0, -18),
                        fillColor: Cesium.Color.WHITE,
                    },
                })
            );
            setSites((previous) => {
                return [...previous, site];
            });
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        next.setInputAction(() => {
            stopPicking();
            setError('');
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    };
    const run = async () => {
        stopPicking();
        clearResult();
        const current = generation.current;
        setBusy(true);
        setError('');
        try {
            const analysis = await analyzeRadarCoverage(viewer.terrainProvider, sites, {
                cellSizeMeters: cellSize,
                lineSampleStepMeters: cellSize,
                maxCells: 1500,
            });
            if (current !== generation.current) return;
            const collection = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
            for (const cell of analysis.cells) {
                const count = cell.coveredBy.length;
                let color = Cesium.Color.CYAN.withAlpha(0.9);
                if (count === 0) color = Cesium.Color.RED.withAlpha(0.8);
                else if (count === 1) color = Cesium.Color.LIME.withAlpha(0.8);
                collection.add({
                    position: Cesium.Cartesian3.fromDegrees(
                        cell.longitude,
                        cell.latitude,
                        cell.terrainHeightMeters + 5
                    ),
                    pixelSize: 5,
                    color,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                });
            }
            points.current = collection;
            setResult(analysis);
            viewer.scene.requestRender();
        } catch (reason) {
            if (current === generation.current)
                setError(reason instanceof Error ? reason.message : '分析失败');
        } finally {
            if (current === generation.current) setBusy(false);
        }
    };
    return (
        <section className="tools-group radar-coverage">
            <h2>雷达地形覆盖</h2>
            <div className="radar-fields">
                <label>
                    安装高度 m
                    <input
                        type="number"
                        min="0"
                        value={height}
                        onChange={(event) => {
                            return setHeight(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    探测距离 m
                    <input
                        type="number"
                        min="1"
                        value={range}
                        onChange={(event) => {
                            return setRange(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    网格边长 m
                    <input
                        type="number"
                        min="1"
                        value={cellSize}
                        onChange={(event) => {
                            return setCellSize(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    朝向 °
                    <input
                        type="number"
                        value={heading}
                        onChange={(event) => {
                            return setHeading(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    水平角 °
                    <input
                        type="number"
                        min="1"
                        max="360"
                        value={fov}
                        onChange={(event) => {
                            return setFov(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    最低仰角 °
                    <input
                        type="number"
                        value={minElevation}
                        onChange={(event) => {
                            return setMinElevation(Number(event.target.value));
                        }}
                    />
                </label>
                <label>
                    最高仰角 °
                    <input
                        type="number"
                        value={maxElevation}
                        onChange={(event) => {
                            return setMaxElevation(Number(event.target.value));
                        }}
                    />
                </label>
            </div>
            <p className="radar-message">
                参数用于接下来添加的雷达；修改已有雷达请清除后重新添加。
            </p>
            <div className="tools-grid">
                <button onClick={addSites}>添加雷达 ({sites.length})</button>
                <button
                    onClick={() => {
                        run();
                    }}
                    disabled={busy || !sites.length}
                >
                    {busy ? '计算中…' : '计算覆盖'}
                </button>
                <button onClick={clearAll}>清除雷达</button>
            </div>
            {error && <p className="radar-message">{error}</p>}
            {result && (
                <div className="radar-result">
                    <div>覆盖：{(result.coveredAreaSquareMeters / 1e6).toFixed(2)} km²</div>
                    <div>盲区：{(result.blindAreaSquareMeters / 1e6).toFixed(2)} km²</div>
                    <div>重叠：{(result.overlapAreaSquareMeters / 1e6).toFixed(2)} km²</div>
                    {Object.entries(result.areaByRadarSquareMeters).map(([id, area]) => {
                        return (
                            <div key={id}>
                                {id}：{(area / 1e6).toFixed(2)} km²
                            </div>
                        );
                    })}
                    <small>
                        红：盲区 / 绿：单站 / 青：多站；按 {result.cellSizeMeters} m 网格估算
                    </small>
                </div>
            )}
        </section>
    );
}
