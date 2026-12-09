import * as Cesium from 'cesium';
import { useEffect, useRef, useState } from 'react';
import {
    useSlopeDirectionAnalysis,
    useVisualFieldAnalysis,
    useVisibilityAnalysis,
    useTurntableSwing,
    useMeasure,
    useDrawing,
    ProfileAnalysis,
    type ProfileResult,
} from '@src/core';
import './tools.css';
import RadarCoveragePanel from '../radarCoverage/RadarCoveragePanel';
import ProfileChart from './ProfileChart';

export default function Tools({ viewer }: { viewer: Cesium.Viewer }) {
    const { measureDistance, measureArea, measureAngle, measureBearing } = useMeasure(
        viewer,
        Cesium
    );
    const { drawing, drawingEntity } = useDrawing(viewer, Cesium);
    const visualFieldAnalysis = useVisualFieldAnalysis();
    const slopeDirectionAnalysis = useSlopeDirectionAnalysis();
    const visibilityAnalysis = useVisibilityAnalysis();
    const turntableSwing = useTurntableSwing();
    const profileAnalysisRef = useRef<ProfileAnalysis | null>(null);
    const [profileResult, setProfileResult] = useState<ProfileResult | null>(null);
    const [profileError, setProfileError] = useState<string | null>(null);

    useEffect(() => {
        // StrictMode 会先执行一次 setup/cleanup，再重新 setup；每次都创建新 handler。
        const analysis = new ProfileAnalysis(viewer);
        profileAnalysisRef.current = analysis;
        return () => {
            if (profileAnalysisRef.current === analysis) profileAnalysisRef.current = null;
            analysis.destroy();
        };
    }, [viewer]);

    useEffect(() => {
        if (!viewer) return;
        visualFieldAnalysis.setInstance(viewer);
        slopeDirectionAnalysis.setInstance(viewer);
        visibilityAnalysis.setInstance(viewer);
        turntableSwing.setInstance(viewer);
    }, [viewer]);

    useEffect(() => {
        return () => {
            measureDistance.deactivate();
            measureArea.deactivate();
            measureAngle.deactivate();
            measureBearing.deactivate();
        };
    }, []);

    const handleClear = () => {
        measureDistance.deactivate();
        measureArea.deactivate();
        measureAngle.deactivate();
        measureBearing.deactivate();
        visualFieldAnalysis.clear();
        slopeDirectionAnalysis.clear();
        profileAnalysisRef.current?.deactivate();
        setProfileResult(null);
        setProfileError(null);
        visibilityAnalysis.clear();
        turntableSwing.clear();
        drawing.clear();
        drawingEntity.clear();
    };

    const handleDistance = () => {
        measureDistance.active({
            clampToGround: true,
            line: {
                // customRender: (meters) => {
                //     return `距离自定义${(meters / 1000).toFixed(3)}km`;
                // },
            },
        });
    };

    const handleArea = () => {
        measureArea.active({
            area: {
                // customRender: (area2d, area3d) => {
                //     return `平面 ${area2d.toFixed(2)} m²，贴地 ${area3d?.toFixed(2) ?? '—'} m²`;
                // },
            },
        });
    };

    const handleAngle = () => {
        measureAngle.active({
            clampToGround: false,
            angle: {
                show: true,
                font: 'bold 12px MicroSoft YaHei',
                // scale: 1.5,
                outlineWidth: 2,
            },
        });
    };

    const handleBearing = () => measureBearing.active();

    const handleVisbility = () => {
        visualFieldAnalysis.active();
    };

    const handleSlopeDirectionAnalysis = () => {
        slopeDirectionAnalysis.active();
    };

    const handleProfileAnalysis = () => {
        setProfileResult(null);
        setProfileError(null);
        profileAnalysisRef.current?.active({
            onResult: setProfileResult,
            onError: (error) => setProfileError(error.message),
        });
    };

    const handleVisibilityAnalysis = () => {
        visibilityAnalysis.active();
    };

    const handleTurntableSwing = () => {
        turntableSwing.active();
    };

    const handleDrawingBillboard = () => {
        drawing.active();
    };

    const handleDrawingDraw = () => {
        drawing.active({
            type: 0,
        });
        drawing.addToolsEventListener('cesiumToolsFxt', (e) => {
            console.log(e);
        });
    };

    const handleDrawingEntity = () => {
        drawingEntity.active({
            type: 3,
        });
        drawingEntity.addToolsEventListener('cesiumToolsFxt', (e) => {
            console.log(e);
        });
    };

    const getPrimvite = () => {
        drawingEntity.create(
            'wkkk',
            [
                {
                    longitude: 109.99036237572159,
                    latitude: 34.21700361286686,
                },
            ],
            {
                type: 0,
                point: {
                    showLabel: true,
                },
            }
        );
        // const primitivesLength = measure?.scene.primitives.length;
        /**
         * TODO: 显示隐藏
         */
        // measure.scene.primitives.show = !measure?.scene.primitives.show
        /**
         * TODO: 修改
         */
        // for (let i = 0; i < primitivesLength; i++) {
        //     const primitiveNum = measure?.scene.primitives.get(i).length;
        //     for (let j = 0; j < primitiveNum; j++) {
        //         const entity = measure?.scene.primitives.get(i).get(j);
        //         console.log(entity instanceof Cesium.Billboard ? entity : '不是')
        //     }
        // }

        /**
         * TODO: 编辑
         */
        // drawing.edit('wkkk', measure, {
        //     type: 4,
        //     point: {
        //         color: Cesium.Color.BLUE,
        //         showLabel: true,
        //     },
        //     label: {
        //         text: '修改了',
        //         showBackground: false
        //     },
        //     polyline: {
        //         color: Cesium.Color.BLUE,
        //     },
        //     polygon: {
        //         color: Cesium.Color.BLACK,
        //         showLabel: true
        //     },
        //     label: {
        //         text: '编辑'
        //     },
        //     billboard: {
        //         image: '/public/resources/images/特征点_预警_默认.png',
        //     }
        // })

        /**
         * TODO: 新增
         */

        // drawimgFace.create([
        //     {
        //         longitude: 109.9949624673448,
        //         latitude: 34.22876194191444,
        //         height: 1450.686516990897
        //     },
        //     {
        //         longitude: 110.0059744858408,
        //         latitude: 34.22830574705477,
        //         height: 1540.711636384433
        //     },
        //     {
        //         longitude: 110.00029263973444,
        //         latitude: 34.216760021564056,
        //         height: 1439.4305063281256
        //     }
        // ], { type: 'line', lineColor: Cesium.Color.RED, width: 1, id: 'wkkk' })
    };

    const groups = [
        {
            title: '测量',
            items: [
                ['距离', handleDistance],
                ['面积', handleArea],
                ['角度', handleAngle],
                ['方位角', handleBearing],
            ],
        },
        {
            title: '空间分析',
            items: [
                ['可视域分析', handleVisbility],
                ['坡向分析', handleSlopeDirectionAnalysis],
                ['剖面分析', handleProfileAnalysis],
                ['透视分析', handleVisibilityAnalysis],
            ],
        },
        {
            title: '绘制与模拟',
            items: [
                ['画点', handleDrawingBillboard],
                ['Primitive 绘制', handleDrawingDraw],
                ['Entity 绘制', handleDrawingEntity],
                ['转台模拟', handleTurntableSwing],
            ],
        },
        { title: '调试', items: [['获取某个实体', getPrimvite]] },
    ] as const;
    return (
        <>
            <aside className="tools-panel" aria-label="测试工具">
                <header className="tools-header">
                    <div>
                        <span className="tools-eyebrow">CESIUM PLAYGROUND</span>
                        <h1>测试工具</h1>
                    </div>
                    <button className="tools-clear" onClick={handleClear}>
                        清除结果
                    </button>
                </header>
                <div className="tools-content">
                    <RadarCoveragePanel viewer={viewer} />
                    {groups.map((group) => (
                        <section className="tools-group" key={group.title}>
                            <h2>{group.title}</h2>
                            <div className="tools-grid">
                                {group.items.map(([label, action]) => (
                                    <button key={label} onClick={action}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            </aside>
            {profileResult && (
                <ProfileChart
                    result={profileResult}
                    onClose={() => {
                        profileAnalysisRef.current?.deactivate();
                        setProfileResult(null);
                    }}
                />
            )}
            {profileError && (
                <div className="profile-error" role="alert">
                    {profileError}
                </div>
            )}
        </>
    );
}
