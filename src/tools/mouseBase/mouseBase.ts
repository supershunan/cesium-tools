import * as Cesium from 'cesium';
import CesiumToolsManage from '../eventTarget/eventTarget';

import type { EventCallback } from '../../type/type';

/**
 * Cesium 鼠标工具的事件基类。子类实现左键、右键和移动处理，并自行登记和清理创建的实体。
 * handler 由调用方创建；本类只移除注册的 input action，不负责销毁 handler。
 */
export default abstract class MouseDrawBase {
    /** 当前 Cesium 场景；仅用于当前工具的交互和绘制。 */
    protected viewer: Cesium.Viewer;
    /** 当前工具使用的屏幕事件处理器。 */
    protected handler: Cesium.ScreenSpaceEventHandler;
    /** 当前工具独立的业务事件通道。 */
    protected cesiumToolsManage: CesiumToolsManage;

    constructor(viewer: Cesium.Viewer, handler: Cesium.ScreenSpaceEventHandler) {
        this.viewer = viewer;
        this.handler = handler;
        this.cesiumToolsManage = new CesiumToolsManage();
    }

    /** 默认激活流程；有状态的子类应覆盖并处理自己的配置与图形。 */
    active(): void;
    active(options: unknown): void;
    active(_options?: unknown): void {
        this.deactivate();
        this.registerEvents();
    }

    /** 停用输入事件；子类需要清理图形时应覆盖此方法并调用 unRegisterEvents。 */
    deactivate(): void {
        this.unRegisterEvents();
    }

    /** 清理当前工具的图形；子类必须覆盖，避免删除 Viewer 中其他工具的实体。 */
    clear(): void {
        this.deactivate();
    }

    /** 左键事件注册钩子；由子类覆盖。 */
    protected leftClickEvent(): void {
        // 子类按需注册。
    }
    /** 右键事件注册钩子；由子类覆盖。 */
    protected rightClickEvent(): void {
        // 子类按需注册。
    }

    /** 鼠标移动事件注册钩子；由子类覆盖。 */
    protected mouseMoveEvent(): void {
        // 子类按需注册。
    }

    protected dispatch<T>(eventName: string, data: T): void {
        this.cesiumToolsManage.dispatch(eventName, data);
    }

    protected addEventListener<T>(eventName: string, callback: EventCallback<T>): void {
        this.cesiumToolsManage.addEventListener(eventName, callback);
    }

    protected removeEventListener<T>(eventName: string, callback?: EventCallback<T>): void {
        this.cesiumToolsManage.removeEventListener(eventName, callback);
    }

    /** 将指针设为十字并让子类注册三个屏幕事件。 */
    protected registerEvents(): void {
        (this.viewer.container as HTMLElement).style.cursor = 'crosshair';
        this.leftClickEvent();
        this.rightClickEvent();
        this.mouseMoveEvent();
    }

    /** 恢复指针并移除本 handler 上的左键、右键与移动事件。 */
    protected unRegisterEvents(): void {
        (this.viewer.container as HTMLElement).style.cursor = 'default';
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
        this.handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    }
}
