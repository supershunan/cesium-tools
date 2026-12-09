import * as Cesium from 'cesium';
import Draw from './draw';
import SlopeAspectAnalysis from './slopeDerectiontAnalysis';
import type { EventCallback } from '../../type/type';

export interface SlopeDirectionAnalysis {
    active: () => void;
    deactivate: () => void;
    clear: () => void;
    setInstance: (viewer: Cesium.Viewer) => void;
    getInstance: () => SlopeAspectAnalysis | null;
    /** 设置网格边长，单位 km，最小 0.01（10 m）；默认按选区自动计算。 */
    setDistance: (value: number) => void;
    cleanInstance: () => void;
    /** 事件名 cesiumToolsFxt */
    addToolsEventListener: (eventName: string, callback: EventCallback<unknown>) => void;
    /** 事件名 cesiumToolsFxt */
    removeToolsEventListener: (eventName: string, callback?: EventCallback<unknown>) => void;
}

/** @deprecated 拼写修正前的公开类型名；请使用 SlopeDirectionAnalysis。 */
export type SlopDerectionAnalysis = SlopeDirectionAnalysis;

const MIN_DISTANCE = 0.01;

let instance: Draw | null = null;
let currentViewer: Cesium.Viewer | null = null;

function ensureInstance(): Draw {
    if (!instance && currentViewer) {
        const handler = new Cesium.ScreenSpaceEventHandler(currentViewer.scene.canvas);
        instance = new Draw(currentViewer, handler);
    }
    if (!instance) {
        throw new Error('SlopeDirectionAnalysis instance not initialized. Call setInstance first.');
    }
    return instance;
}

const slopDerectionAnalysis: SlopeDirectionAnalysis = {
    active: () => {
        ensureInstance().active();
    },
    deactivate: () => {
        instance?.deactivate();
    },
    clear: () => {
        instance?.clear();
    },
    setInstance: (viewer: Cesium.Viewer) => {
        if (instance) {
            instance.deactivate();
            instance.handler.destroy();
        }
        currentViewer = viewer;
        instance = null;
    },
    getInstance: () => {
        return instance?.slopeAspectAnalysis ?? null;
    },
    setDistance: (value: number) => {
        if (!Number.isFinite(value) || value < MIN_DISTANCE) {
            throw new Error(`坡向分析网格边长最小为 ${MIN_DISTANCE} km`);
        }
        ensureInstance().distance = value;
    },
    cleanInstance: () => {
        if (instance) {
            instance.deactivate();
            instance.handler.destroy();
            instance = null;
        }
        currentViewer = null;
    },
    addToolsEventListener: (eventName, callback) => {
        ensureInstance().addToolsEventListener(eventName, callback);
    },
    removeToolsEventListener: (eventName, callback) => {
        ensureInstance().removeToolsEventListener(eventName, callback);
    },
};

/** 坡向分析 */
export function useSlopeDirectionAnalysis(): SlopeDirectionAnalysis {
    return slopDerectionAnalysis;
}
