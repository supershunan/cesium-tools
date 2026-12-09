import * as Cesium from 'cesium';
import LengthMeasurement from './lengthMeasurement';
import AreaMeasurement from './areaMeasurement';
import AngleMeasurement from './angleMeasurement';
import BearingMeasurement from './bearingMeasurement';
import { EventCallback } from '../../type/type';
import { MeasureTypeEnum } from '../../enum/enum';

export interface LabelOptions {
    /** 默认 true；为 false 时不显示标签 */
    show?: boolean;
    template?: string;
    font?: string;
    scale?: number;
    fillColor?: Cesium.Color;
    outlineColor?: Cesium.Color;
    outlineWidth?: number;
    style?: Cesium.LabelStyle;
    showBackground?: boolean;
    verticalOrigin?: Cesium.VerticalOrigin;
    horizontalOrigin?: Cesium.HorizontalOrigin;
    pixelOffset?: Cesium.Cartesian2;
    disableDepthTestDistance?: number;
    /**
     * 自定义标签文案；入参为原始数值（米、度等），便于自行换算或国际化
     * - 长度：value1 为当前线段距离（clampToGround 时为椭球测地距离，并非沿地形距离；否则为空间直线距离）
     * - 面积：value1 为椭球面积、value2 为笛卡尔面积、value3 为地形表面积（平方米；移动预览时未计算）
     * - 角度：边长标签 value1 为平面距离；角点标签 value1 为角度（度）
     * - 方位角：value1 为从真北顺时针计算的角度（度，0～360）
     */
    customRender?: (value1: number, value2?: number, value3?: number, value4?: number) => string;
}

export interface AngleActiveOptions {
    clampToGround?: boolean;
    /** 默认相当于 `true`。设为 `false` 时不在移动中实时更新距离与角度预览标签，仅保留折线预览。 */
    liveUpdateOnMove?: boolean;
    distance?: LabelOptions;
    angle?: LabelOptions;
}

export interface AreaActiveOptions {
    clampToGround?: boolean;
    /** 地形表面积采样网格边长，单位米；值越小越精细但越慢。 */
    terrainSampleStepMeters?: number;
    /** 未设置 terrainSampleStepMeters 时，最长方向默认切分数量。 */
    terrainGridSegments?: number;
    /** 默认相当于 `true`。设为 `false` 时不在移动中实时更新面积标签，仅保留多边形预览。 */
    liveUpdateOnMove?: boolean;
    area?: LabelOptions;
}

export interface LengthActiveOptions {
    clampToGround?: boolean;
    /** 默认相当于 `true`。设为 `false` 时不在移动中实时更新测距标签，仅保留折线预览。 */
    liveUpdateOnMove?: boolean;
    line?: LabelOptions;
}

export interface BearingActiveOptions {
    /** 方位角标签。默认显示 N 35° E 等象限方位；template 中第一个 {} 为 0～360° 数值。 */
    bearing?: Pick<
        LabelOptions,
        | 'show'
        | 'template'
        | 'font'
        | 'fillColor'
        | 'outlineColor'
        | 'outlineWidth'
        | 'style'
        | 'customRender'
    >;
}

export interface BearingMeasurementResult {
    /** 固定为 bearingMeasurement，用于区分同一事件通道上的工具结果。 */
    type: 'bearingMeasurement';
    /** 右键完成测量后派发。 */
    status: 'finished';
    /** 起点真北顺时针到终点方向的角度，单位度，范围 [0, 360)。 */
    bearing: number;
    /** 起点，Cesium 世界坐标（ECEF），单位米。 */
    start: Cesium.Cartesian3;
    /** 终点，Cesium 世界坐标（ECEF），单位米。 */
    end: Cesium.Cartesian3;
}

export interface MeasurementActions<T = unknown, TEvent = unknown> {
    /** 激活 */
    active: (options?: T) => void;
    /** 注销 */
    deactivate: () => void;
    /** 清除图层 */
    clear: () => void;
    /** 订阅工具事件；具体事件名取决于测量类型。 */
    addToolsEventListener: (eventName: string, callback: EventCallback<TEvent>) => void;
    /** 移除工具事件监听。 */
    removeToolsEventListener: (eventName: string, callback?: EventCallback<TEvent>) => void;
}

export interface Measure {
    /** 距离测量 */
    measureDistance: MeasurementActions<LengthActiveOptions>;
    /** 面积测量 */
    measureArea: MeasurementActions<AreaActiveOptions>;
    /** 角度测量 */
    measureAngle: MeasurementActions<AngleActiveOptions>;
    /**
     * 两点真北方位角测量：active() 后左键选起点，移动鼠标预览，右键确定终点。
     * addToolsEventListener('cesiumToolsFxt', (event) => console.log(event.detail.bearing))
     * 可读取完成角度；clear() 仅清图形，deactivate() 清图形并退出交互。
     */
    measureBearing: MeasurementActions<BearingActiveOptions, BearingMeasurementResult>;
}

export function useMeasure(viewer: Cesium.Viewer, cesium: typeof Cesium): Measure {
    // 通用的创建测量方法
    const createMeasurement = <T = unknown, TEvent = unknown>(
        MeasurementClass: new (
            viewer: Cesium.Viewer,
            handler: Cesium.ScreenSpaceEventHandler,
            cesium: typeof Cesium
        ) => MeasurementActions<T, TEvent>,
        _type: string
    ): MeasurementActions<T, TEvent> => {
        const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
        const measurement = new MeasurementClass(viewer, handler, cesium);

        return {
            active: (options?: T) => {
                measurement.active(options);
            },
            deactivate: () => {
                measurement.deactivate();
            },
            clear: () => {
                measurement.clear();
            },
            addToolsEventListener: (eventName, callback) => {
                measurement.addToolsEventListener(eventName, callback);
            },
            removeToolsEventListener: (eventName, callback) => {
                measurement.removeToolsEventListener(eventName, callback);
            },
        };
    };

    // 使用通用方法创建不同的测量类型
    const measureDistance = createMeasurement<LengthActiveOptions>(
        LengthMeasurement,
        MeasureTypeEnum.distance
    );
    const measureArea = createMeasurement<AreaActiveOptions>(AreaMeasurement, MeasureTypeEnum.area);
    const measureAngle = createMeasurement<AngleActiveOptions>(
        AngleMeasurement,
        MeasureTypeEnum.angle
    );
    const measureBearing = createMeasurement<BearingActiveOptions, BearingMeasurementResult>(
        BearingMeasurement,
        MeasureTypeEnum.bearing
    );

    return { measureDistance, measureArea, measureAngle, measureBearing };
}
