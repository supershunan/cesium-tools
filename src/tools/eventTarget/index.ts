import CesiumToolsManage from './eventTarget';
import type { EventCallback } from '../../type/type';

/** 由工厂函数返回的事件接口；同一次调用返回的三个方法共享一个事件目标。 */
interface CesiumToolsManageActions {
    dispatch: <T>(eventName: string, data: T) => void;
    addEventListener: <T>(eventName: string, callback: EventCallback<T>) => void;
    removeEventListener: <T>(eventName: string, callback?: EventCallback<T>) => void;
}

/** 创建独立的工具事件通道；需要共享事件时保存并复用返回值。 */
export default function useCesiumToolsManage(): CesiumToolsManageActions {
    const instance = new CesiumToolsManage();

    const dispatch = <T>(eventName: string, data: T): void => {
        instance.dispatch(eventName, data);
    };

    const addEventListener = <T>(eventName: string, callback: EventCallback<T>): void => {
        instance.addEventListener(eventName, callback);
    };

    const removeEventListener = <T>(eventName: string, callback?: EventCallback<T>): void => {
        instance.removeEventListener(eventName, callback);
    };

    return {
        dispatch,
        addEventListener,
        removeEventListener,
    };
}
