import type { EventCallback } from '../../type/type';

/** 每个工具实例独立的事件通道；监听器只会收到同一实例派发的事件。 */
export default class CesiumToolsManage {
    /** 浏览器原生事件目标；与 Cesium Viewer 的事件系统互不影响。 */
    private eventTarget: EventTarget;

    constructor() {
        this.eventTarget = new EventTarget();
    }

    /** 以 CustomEvent.detail 传递结果；事件名由调用工具约定。 */
    dispatch<T>(eventName: string, data: T): void {
        const event = new CustomEvent<T>(eventName, { detail: data });
        this.eventTarget.dispatchEvent(event);
    }

    /** 订阅事件。移除时必须传入同一个 callback 引用。 */
    addEventListener<T>(eventName: string, callback: EventCallback<T>): void {
        this.eventTarget.addEventListener(eventName, callback as EventListener);
    }

    /** 按事件名和 callback 移除监听；省略 callback 时不执行移除。 */
    removeEventListener<T>(eventName: string, callback?: EventCallback<T>): void {
        if (!callback) return;
        this.eventTarget.removeEventListener(eventName, callback as EventListener);
    }
}
