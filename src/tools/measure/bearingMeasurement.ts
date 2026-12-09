import * as Cesium from 'cesium';
import MouseEvent from '../mouseBase/mouseBase';
import { ToolsEventTypeEnum } from '../../enum/enum';
import { EventCallback } from '../../type/type';
import type { BearingActiveOptions } from '.';

/** 从起点指向终点的真北方位角，顺时针为正，范围 [0, 360)。 */
export default class BearingMeasurement extends MouseEvent {
    private start?: Cesium.Cartesian3;
    private entities: Cesium.Entity[] = [];
    private options?: BearingActiveOptions;
    private previewLine?: Cesium.Entity;
    private previewLabel?: Cesium.Entity;
    private previewEnd?: Cesium.Cartesian3;

    constructor(viewer: Cesium.Viewer, handler: Cesium.ScreenSpaceEventHandler) {
        super(viewer, handler);
    }

    active(options?: BearingActiveOptions): void {
        this.deactivate();
        this.options = options;
        this.registerEvents();
    }

    deactivate(): void {
        this.clear();
        this.unRegisterEvents();
    }

    clear(): void {
        this.clearPreview();
        this.entities.forEach((entity) => this.viewer.entities.remove(entity));
        this.entities = [];
        this.start = undefined;
    }

    addToolsEventListener<T>(eventName: string, callback: EventCallback<T>): void {
        this.addEventListener(eventName, callback);
    }

    removeToolsEventListener<T>(eventName: string, callback?: EventCallback<T>): void {
        this.removeEventListener(eventName, callback);
    }

    protected leftClickEvent(): void {
        this.handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
            const position = this.pickGround(event.position);
            if (!Cesium.defined(position)) return;
            if (!this.start) {
                this.start = position;
                this.addPoint(position);
                this.entities.push(
                    this.viewer.entities.add({
                        position,
                        label: {
                            font: '14px sans-serif',
                            fillColor: Cesium.Color.YELLOW,
                            outlineColor: Cesium.Color.BLACK,
                            outlineWidth: 2,
                            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                            pixelOffset: new Cesium.Cartesian2(0, -22),
                            disableDepthTestDistance: Number.POSITIVE_INFINITY,
                        },
                    })
                );
                return;
            }

            const bearing = this.getBearing(this.start, position);
            if (bearing === undefined) return;
            this.clearPreview();
            this.addPoint(position);
            this.entities.push(
                this.viewer.entities.add({
                    polyline: {
                        positions: [this.start, position],
                        width: 2,
                        material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.CHARTREUSE),
                    },
                })
            );
            const label = this.options?.bearing;
            this.entities.push(
                this.viewer.entities.add({
                    position,
                    label: {
                        text: label?.customRender?.(bearing) ?? this.formatBearing(bearing),
                        show: label?.show !== false,
                        font: label?.font ?? '14px sans-serif',
                        fillColor: label?.fillColor ?? Cesium.Color.WHITE,
                        outlineColor: label?.outlineColor ?? Cesium.Color.BLACK,
                        outlineWidth: label?.outlineWidth ?? 2,
                        style: label?.style ?? Cesium.LabelStyle.FILL_AND_OUTLINE,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                })
            );
            this.dispatch('cesiumToolsFxt', {
                type: ToolsEventTypeEnum.bearingMeasurement,
                status: 'finished',
                bearing,
                start: this.start,
                end: position,
            });
            this.start = undefined;
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    }

    protected rightClickEvent(): void {
        this.handler.setInputAction(() => {
            this.clearPreview();
            this.start = undefined;
            this.unRegisterEvents();
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    }

    protected mouseMoveEvent(): void {
        this.handler.setInputAction((event: { endPosition: Cesium.Cartesian2 }) => {
            if (!this.start) return;
            const position = this.pickGround(event.endPosition);
            if (!Cesium.defined(position)) return;
            const bearing = this.getBearing(this.start, position);
            if (bearing === undefined) return;
            this.previewEnd = position;
            const label = this.options?.bearing;
            if (!this.previewLine) {
                this.previewLine = this.viewer.entities.add({
                    polyline: {
                        positions: new Cesium.CallbackProperty(
                            () => [this.start!, this.previewEnd!],
                            false
                        ),
                        width: 2,
                        material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.CHARTREUSE),
                    },
                });
            }
            const text = label?.customRender?.(bearing) ?? this.formatBearing(bearing);
            if (!this.previewLabel) {
                this.previewLabel = this.viewer.entities.add({
                    position,
                    label: {
                        text,
                        show: label?.show !== false,
                        font: label?.font ?? '14px sans-serif',
                        fillColor: label?.fillColor ?? Cesium.Color.WHITE,
                        outlineColor: label?.outlineColor ?? Cesium.Color.BLACK,
                        outlineWidth: label?.outlineWidth ?? 2,
                        style: label?.style ?? Cesium.LabelStyle.FILL_AND_OUTLINE,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                });
            } else {
                this.previewLabel.position = new Cesium.ConstantPositionProperty(position);
                this.previewLabel.label!.text = new Cesium.ConstantProperty(text);
            }
            this.viewer.scene.requestRender();
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    }

    private clearPreview(): void {
        if (this.previewLine) this.viewer.entities.remove(this.previewLine);
        if (this.previewLabel) this.viewer.entities.remove(this.previewLabel);
        this.previewLine = undefined;
        this.previewLabel = undefined;
        this.previewEnd = undefined;
    }

    private pickGround(screenPosition: Cesium.Cartesian2): Cesium.Cartesian3 | undefined {
        const ray = this.viewer.camera.getPickRay(screenPosition);
        return ray ? this.viewer.scene.globe.pick(ray, this.viewer.scene) : undefined;
    }

    private getBearing(start: Cesium.Cartesian3, end: Cesium.Cartesian3): number | undefined {
        const from = Cesium.Cartographic.fromCartesian(start);
        const to = Cesium.Cartographic.fromCartesian(end);
        const deltaLongitude = to.longitude - from.longitude;
        const east = Math.sin(deltaLongitude) * Math.cos(to.latitude);
        const north =
            Math.cos(from.latitude) * Math.sin(to.latitude) -
            Math.sin(from.latitude) * Math.cos(to.latitude) * Math.cos(deltaLongitude);
        if (Math.hypot(east, north) < 1e-12) return undefined;
        return (Cesium.Math.toDegrees(Math.atan2(east, north)) + 360) % 360;
    }

    private formatBearing(bearing: number): string {
        const northSouth = bearing <= 90 || bearing >= 270 ? 'N' : 'S';
        const eastWest = bearing <= 180 ? 'E' : 'W';
        const quadrantAngle =
            bearing <= 90
                ? bearing
                : bearing <= 180
                  ? 180 - bearing
                  : bearing <= 270
                    ? bearing - 180
                    : 360 - bearing;
        return `${northSouth} ${quadrantAngle.toFixed(2)}° ${eastWest}`;
    }

    private addPoint(position: Cesium.Cartesian3): void {
        this.entities.push(
            this.viewer.entities.add({
                position,
                point: {
                    color: Cesium.Color.YELLOW,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 1,
                    pixelSize: 8,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
            })
        );
    }
}
