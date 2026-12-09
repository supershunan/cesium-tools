// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
import glsl from './glsl';
import * as Cesium from 'cesium';
import { ViewShedOptions } from './type';

class ViewShed {
    /** Cesium三维视窗 */
    viewer: Cesium.Viewer;
    /** 开始坐标 */
    viewPosition: Cesium.Cartesian3;
    /** 结束坐标 */
    viewPositionEnd: Cesium.Cartesian3;
    /** 观测距离（单位`米`，默认值100）*/
    private viewDistance: number;
    /** 航向角（单位`度`，默认值0） */
    private viewHeading: number;
    /** 俯仰角（单位`度`，默认值0） */
    private viewPitch: number;
    /** 可视域水平夹角（单位`度`，默认值90） */
    horizontalViewAngle: number;
    /** 可视域垂直夹角（单位`度`，默认值60） */
    verticalViewAngle: number;
    /** 可视区域颜色（默认值`绿色`） */
    visibleAreaColor: Cesium.Color;
    /** 不可视区域颜色（默认值`红色`） */
    invisibleAreaColor: Cesium.Color;
    /** 阴影贴图是否可用 */
    enabled: boolean;
    /** 是否启用柔和阴影 */
    softShadows: boolean;
    /** 每个阴影贴图的大小 */
    size: number;
    /** 视锥线，是否显示 */
    isSketch: boolean;
    private sketch?: Cesium.Entity;
    private frustumOutline?: Cesium.Primitive;
    private postStage?: Cesium.PostProcessStage | Cesium.PostProcessStageComposite;
    private lightCamera?: Cesium.Camera;
    private shadowMap?: Cesium.ShadowMap;
    private terrainOverlays: Cesium.GroundPrimitive[] = [];
    private terrainGrid?: Cesium.GroundPolylinePrimitive;
    private terrainRequest = 0;
    private terrainFinalized = false;
    /** 恢复场景：通视依赖地形向 ShadowMap 投射，默认 Globe 为 RECEIVE_ONLY 时立方体阴影为空 */
    private sceneShadowMapBackup?: Cesium.ShadowMap | null;
    private globeShadowsBackup?: Cesium.ShadowMode;
    private viewerShadowsBackup?: boolean;
    private globeDepthTestBackup?: boolean;
    private readonly _scratchVisibleColor = new Cesium.Cartesian4();
    private readonly _scratchInvisibleColor = new Cesium.Cartesian4();
    private readonly _scratchShadowBias = new Cesium.Cartesian4();
    private readonly _scratchTexelBias = new Cesium.Cartesian4();
    private readonly _scratchTexelStep = new Cesium.Cartesian2();
    /** 与 frameState.frameNumber 对齐，每帧只 update 一次 ShadowMap，避免多 uniform 回调重复更新导致同帧采样不一致 */
    private _shadowUpdateFrame = -1;

    constructor(viewer: Cesium.Viewer, options: ViewShedOptions) {
        this.viewer = viewer;
        this.viewPosition = options.viewPosition;
        this.viewPositionEnd = options.viewPositionEnd;
        this.viewDistance = this.viewPositionEnd
            ? Cesium.Cartesian3.distance(this.viewPosition, this.viewPositionEnd)
            : options.viewDistance || 1000.0;
        this.viewHeading = this.viewPositionEnd
            ? this.getHeading(this.viewPosition, this.viewPositionEnd)
            : options.viewHeading || 0.0;
        this.viewPitch = this.viewPositionEnd
            ? this.getPitch(this.viewPosition, this.viewPositionEnd)
            : options.viewPitch || 0.0;
        this.horizontalViewAngle = options.horizontalViewAngle || 90.0;
        this.verticalViewAngle = options.verticalViewAngle || 60.0;
        this.visibleAreaColor = options.visibleAreaColor || Cesium.Color.GREEN;
        this.invisibleAreaColor = options.invisibleAreaColor || Cesium.Color.RED;
        this.enabled = typeof options.enabled === 'boolean' ? options.enabled : true;
        this.softShadows = typeof options.softShadows === 'boolean' ? options.softShadows : true;
        this.size = options.size || 2048;
        this.isSketch = true;
    }

    add(preview = false) {
        this.ensureShadowCastContext();
        this.createLightCamera();
        this.createShadowMap(preview);
        this.drawSketch();
        this.createPostStage();
    }

    update(preview = false) {
        if (this.terrainFinalized && !preview) {
            this.finalizeTerrain();
            return;
        }
        if (!Number.isFinite(this.viewDistance) || this.viewDistance < 1) {
            this.clear();
            return;
        }
        this.clear();
        this.add(preview);
        if (!this.isSketch) {
            this.clearSketch();
        }
    }

    /**
     * @method 更新终点坐标，从而实时更新绘制的实体的方向和半径
     *
     */
    updatePosition(viewPositionEnd: Cesium.Cartesian3) {
        this.viewPositionEnd = viewPositionEnd;
        this.viewDistance = Cesium.Cartesian3.distance(this.viewPosition, this.viewPositionEnd);
        this.viewHeading = this.getHeading(this.viewPosition, this.viewPositionEnd);
        this.viewPitch = this.getPitch(this.viewPosition, this.viewPositionEnd);
    }

    clear() {
        this.terrainRequest++;
        this.terrainFinalized = false;
        this.terrainOverlays.forEach((overlay) => {
            this.viewer.scene.groundPrimitives.remove(overlay);
        });
        this.terrainOverlays = [];
        if (this.terrainGrid) {
            this.viewer.scene.groundPrimitives.remove(this.terrainGrid);
            this.terrainGrid = undefined;
        }
        if (this.sketch) {
            this.viewer.entities.remove(this.sketch);
            this.sketch = undefined;
        }
        if (this.frustumOutline) {
            this.viewer.scene.primitives.remove(this.frustumOutline);
            this.frustumOutline = undefined;
        }
        if (this.postStage) {
            this.viewer.scene.postProcessStages.remove(this.postStage);
            this.postStage = undefined;
        }
        if (this.shadowMap) {
            const sm = this.shadowMap;
            this.shadowMap = undefined;
            this._shadowUpdateFrame = -1;
            if (typeof sm.destroy === 'function') {
                sm.destroy();
            }
        }
        if (this.sceneShadowMapBackup !== undefined) {
            this.viewer.scene.shadowMap = this.sceneShadowMapBackup ?? undefined;
        }
        this.sceneShadowMapBackup = undefined;

        const globe = this.viewer.scene.globe;
        if (globe && this.globeShadowsBackup !== undefined) {
            globe.shadows = this.globeShadowsBackup;
            this.globeShadowsBackup = undefined;
        }
        if (this.viewerShadowsBackup !== undefined) {
            this.viewer.shadows = this.viewerShadowsBackup;
            this.viewerShadowsBackup = undefined;
        }
        if (globe && this.globeDepthTestBackup !== undefined) {
            globe.depthTestAgainstTerrain = this.globeDepthTestBackup;
            this.globeDepthTestBackup = undefined;
        }
    }

    /**
     * 固定地形采样与遮挡判定：WGS84/ECEF 坐标，局部 ENU 方向，距离单位米。
     * 从 viewer.terrainProvider 采样；每条射线 32 段、水平角 72 段。
     * 精度受地形源和采样间距限制；有三维模型时再用最精细射线拾取检查遮挡。
     */
    async finalizeTerrain(): Promise<void> {
        this.clear();
        if (!Number.isFinite(this.viewDistance) || this.viewDistance < 1) return;
        this.terrainFinalized = true;
        const request = this.terrainRequest;
        const angularSteps = 72;
        const radialSteps = 32;
        const frame = Cesium.Transforms.eastNorthUpToFixedFrame(this.viewPosition);
        const inverse = Cesium.Matrix4.inverseTransformation(frame, new Cesium.Matrix4());
        const positions: Cesium.Cartographic[] = [];
        for (let a = 0; a <= angularSteps; a++) {
            const heading = Cesium.Math.toRadians(
                this.viewHeading -
                    this.horizontalViewAngle / 2 +
                    (this.horizontalViewAngle * a) / angularSteps
            );
            for (let r = 0; r <= radialSteps; r++) {
                const distance = Math.max(1, (this.viewDistance * r) / radialSteps);
                const local = new Cesium.Cartesian3(
                    Math.sin(heading) * distance,
                    Math.cos(heading) * distance,
                    0
                );
                const world = Cesium.Matrix4.multiplyByPoint(frame, local, new Cesium.Cartesian3());
                positions.push(Cesium.Cartographic.fromCartesian(world));
            }
        }
        try {
            const provider = this.viewer.terrainProvider;
            if (provider.availability) {
                await Cesium.sampleTerrainMostDetailed(provider, positions);
            } else {
                await Cesium.sampleTerrain(provider, 12, positions);
            }
        } catch (error) {
            if (request === this.terrainRequest) {
                // eslint-disable-next-line no-console
                console.error('可视域地形采样失败', error);
            }
            return;
        }
        if (request !== this.terrainRequest || this.viewer.isDestroyed()) return;
        if (
            positions.some((point) => {
                return !Number.isFinite(point.height);
            })
        ) {
            // eslint-disable-next-line no-console
            console.error('可视域地形采样缺少高程，无法生成可靠结果');
            return;
        }

        const columns = radialSteps + 1;
        const vertices = positions.map((point) => {
            return Cesium.Cartesian3.fromRadians(point.longitude, point.latitude, point.height);
        });
        const cells: Array<{
            corners: Cesium.Cartesian3[];
            target: Cesium.Cartesian3;
            visible: boolean;
        }> = [];
        const halfVertical = this.verticalViewAngle / 2;
        for (let a = 0; a < angularSteps; a++) {
            let maximumSlope = -Infinity;
            for (let r = 1; r <= radialSteps; r++) {
                const index = a * columns + r;
                const local = Cesium.Matrix4.multiplyByPoint(
                    inverse,
                    vertices[index],
                    new Cesium.Cartesian3()
                );
                const horizontal = Math.hypot(local.x, local.y);
                const slope = local.z / horizontal;
                const pitch = Cesium.Math.toDegrees(Math.atan(slope));
                const inVerticalField = Math.abs(pitch - this.viewPitch) <= halfVertical;
                const visible = inVerticalField && slope >= maximumSlope - 0.001;
                maximumSlope = Math.max(maximumSlope, slope);
                if (!inVerticalField) continue;
                const corners = [
                    vertices[a * columns + r - 1],
                    vertices[(a + 1) * columns + r - 1],
                    vertices[(a + 1) * columns + r],
                    vertices[index],
                ];
                cells.push({ corners, target: vertices[index], visible });
            }
        }
        if (this.hasModels()) {
            try {
                await this.applyModelOcclusion(cells, request);
            } catch (error) {
                if (request === this.terrainRequest) {
                    // eslint-disable-next-line no-console
                    console.error('可视域模型遮挡计算失败', error);
                }
                return;
            }
        }
        if (request !== this.terrainRequest || this.viewer.isDestroyed()) return;

        const visibleInstances: Cesium.GeometryInstance[] = [];
        const hiddenInstances: Cesium.GeometryInstance[] = [];
        for (const cell of cells) {
            (cell.visible ? visibleInstances : hiddenInstances).push(
                new Cesium.GeometryInstance({
                    geometry: Cesium.PolygonGeometry.fromPositions({ positions: cell.corners }),
                    attributes: {
                        color: Cesium.ColorGeometryInstanceAttribute.fromColor(
                            (cell.visible
                                ? this.visibleAreaColor
                                : this.invisibleAreaColor
                            ).withAlpha(0.5)
                        ),
                    },
                })
            );
        }
        if (request !== this.terrainRequest) return;
        for (const instances of [visibleInstances, hiddenInstances]) {
            if (instances.length === 0) continue;
            this.terrainOverlays.push(
                this.viewer.scene.groundPrimitives.add(
                    new Cesium.GroundPrimitive({
                        geometryInstances: instances,
                        appearance: new Cesium.PerInstanceColorAppearance({ translucent: true }),
                        classificationType: Cesium.ClassificationType.TERRAIN,
                        asynchronous: true,
                    })
                )
            );
        }
        if (this.isSketch) this.drawTerrainGrid(vertices, angularSteps, radialSteps);
        this.viewer.scene.requestRender();
    }

    private hasModels(): boolean {
        const containsModel = (collection: Cesium.PrimitiveCollection): boolean => {
            for (let i = 0; i < collection.length; i++) {
                const primitive = collection.get(i);
                if (
                    primitive instanceof Cesium.Cesium3DTileset ||
                    primitive instanceof Cesium.Model
                ) {
                    return true;
                }
                if (primitive instanceof Cesium.PrimitiveCollection && containsModel(primitive)) {
                    return true;
                }
            }
            return false;
        };
        return (
            containsModel(this.viewer.scene.primitives) ||
            this.viewer.entities.values.some((entity) => {
                return Boolean(entity.model);
            })
        );
    }

    private async applyModelOcclusion(
        cells: Array<{ target: Cesium.Cartesian3; visible: boolean }>,
        request: number
    ): Promise<void> {
        const candidates = cells.filter((cell) => {
            return cell.visible;
        });
        let next = 0;
        const worker = async () => {
            while (next < candidates.length && request === this.terrainRequest) {
                const cell = candidates[next++];
                const direction = Cesium.Cartesian3.subtract(
                    cell.target,
                    this.viewPosition,
                    new Cesium.Cartesian3()
                );
                const targetDistance = Cesium.Cartesian3.magnitude(direction);
                if (targetDistance < 2) continue;
                Cesium.Cartesian3.normalize(direction, direction);
                const origin = Cesium.Cartesian3.multiplyByScalar(
                    direction,
                    0.5,
                    new Cesium.Cartesian3()
                );
                Cesium.Cartesian3.add(this.viewPosition, origin, origin);
                const hit = await this.viewer.scene.pickFromRayMostDetailed(
                    new Cesium.Ray(origin, direction)
                );
                if (
                    hit?.object &&
                    hit.position &&
                    Cesium.Cartesian3.distance(origin, hit.position) < targetDistance - 1.5
                ) {
                    cell.visible = false;
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(8, candidates.length) }, worker));
    }

    /** 绘制贴地网线，不复用悬空的椭球轮廓。 */
    private drawTerrainGrid(
        vertices: Cesium.Cartesian3[],
        angularSteps: number,
        radialSteps: number
    ): void {
        const columns = radialSteps + 1;
        const instances: Cesium.GeometryInstance[] = [];
        const addLine = (positions: Cesium.Cartesian3[]) => {
            instances.push(
                new Cesium.GeometryInstance({
                    geometry: new Cesium.GroundPolylineGeometry({ positions, width: 1 }),
                    attributes: {
                        color: Cesium.ColorGeometryInstanceAttribute.fromColor(
                            Cesium.Color.GHOSTWHITE.withAlpha(0.5)
                        ),
                    },
                })
            );
        };
        for (let a = 0; a <= angularSteps; a += 6) {
            addLine(vertices.slice(a * columns, (a + 1) * columns));
        }
        for (let r = 4; r <= radialSteps; r += 4) {
            const arc: Cesium.Cartesian3[] = [];
            for (let a = 0; a <= angularSteps; a++) {
                arc.push(vertices[a * columns + r]);
            }
            addLine(arc);
        }
        this.terrainGrid = this.viewer.scene.groundPrimitives.add(
            new Cesium.GroundPolylinePrimitive({
                geometryInstances: instances,
                appearance: new Cesium.PolylineColorAppearance(),
                asynchronous: true,
            })
        );
    }

    private getFrameState() {
        return this.viewer.scene.frameState;
    }

    private syncShadowMapForFrame(): void {
        if (!this.shadowMap) {
            return;
        }
        const fs = this.getFrameState();
        if (!fs) {
            return;
        }
        const n = fs.frameNumber;
        if (this._shadowUpdateFrame !== n) {
            this.shadowMap.update(fs);
            this._shadowUpdateFrame = n;
        }
    }

    private ensureShadowCastContext() {
        const globe = this.viewer.scene.globe;
        if (globe) {
            if (this.globeShadowsBackup === undefined) {
                this.globeShadowsBackup = globe.shadows;
            }
            globe.shadows = Cesium.ShadowMode.ENABLED;

            if (this.globeDepthTestBackup === undefined) {
                this.globeDepthTestBackup = globe.depthTestAgainstTerrain;
            }
            globe.depthTestAgainstTerrain = true;
        }

        if (this.viewerShadowsBackup === undefined) {
            this.viewerShadowsBackup = this.viewer.shadows;
        }
        this.viewer.shadows = true;
    }

    private clearSketch() {
        if (this.sketch) {
            this.viewer.entities.remove(this.sketch);
            this.sketch = undefined;
        }
    }

    /**
     * @method 创建相机
     */
    private createLightCamera() {
        this.lightCamera = new Cesium.Camera(this.viewer.scene);
        this.lightCamera.position = this.viewPosition;
        this.lightCamera.frustum.near = this.viewDistance * 0.001; //近截面距离
        this.lightCamera.frustum.far = this.viewDistance; // 远截面距离
        const hr = Cesium.Math.toRadians(this.horizontalViewAngle);
        const vr = Cesium.Math.toRadians(this.verticalViewAngle);
        const aspectRatio =
            (this.viewDistance * Math.tan(hr / 2) * 2) / (this.viewDistance * Math.tan(vr / 2) * 2);
        if (this.lightCamera.frustum instanceof Cesium.PerspectiveFrustum) {
            this.lightCamera.frustum.aspectRatio = aspectRatio; // 截面宽高比
        }
        // 视场角
        if (this.lightCamera.frustum instanceof Cesium.PerspectiveFrustum) {
            // 计算视场角并设置 fov
            this.lightCamera.frustum.fov = hr > vr ? hr : vr;
        }
        this.lightCamera.setView({
            destination: this.viewPosition, // 相机最终的位置
            orientation: {
                // 相机的三个重要属性 x、y、z
                heading: Cesium.Math.toRadians(this.viewHeading || 0), // 航向
                pitch: Cesium.Math.toRadians(this.viewPitch || 0), // 音高
                roll: 0, // 弧度
            },
        });
    }

    /**
     * @method 创建阴影贴图
     */
    private createShadowMap(preview: boolean) {
        const shadowOption = {
            context: this.viewer.scene.context,
            lightCamera: this.lightCamera as Cesium.Camera,
            enabled: this.enabled,
            isPointLight: true,
            pointLightRadius: this.viewDistance,
            cascadesEnabled: false,
            size: preview ? Math.min(this.size, 512) : this.size,
            softShadows: preview ? false : this.softShadows,
            normalOffset: false,
            fromLightSource: false,
        };
        if (this.sceneShadowMapBackup === undefined) {
            this.sceneShadowMapBackup = this.viewer.scene.shadowMap ?? null;
        }
        this.shadowMap = new Cesium.ShadowMap(shadowOption);
        this.viewer.scene.shadowMap = this.shadowMap;
    }

    /**
     * @method 创建PostStage
     * 导入的glsl是做片元着色的
     */
    private createPostStage() {
        const fs = glsl;
        const postStage = new Cesium.PostProcessStage({
            fragmentShader: fs, // 要使用的片段着色器
            uniforms: {
                shadowMap_textureCube: () => {
                    this.syncShadowMapForFrame();
                    return this.shadowMap._shadowMapTexture;
                },
                shadowMap_matrix: () => {
                    this.syncShadowMapForFrame();
                    return this.shadowMap._shadowMapMatrix;
                },
                shadowMap_lightPositionEC: () => {
                    this.syncShadowMapForFrame();
                    return this.shadowMap._lightPositionEC;
                },
                shadowMap_normalOffsetScaleDistanceMaxDistanceAndDarkness: () => {
                    this.syncShadowMapForFrame();
                    const bias = this.shadowMap._pointBias;
                    return Cesium.Cartesian4.fromElements(
                        bias.normalOffsetScale,
                        this.shadowMap._distance,
                        this.shadowMap.maximumDistance,
                        0.0,
                        this._scratchShadowBias
                    );
                },
                shadowMap_texelSizeDepthBiasAndNormalShadingSmooth: () => {
                    this.syncShadowMapForFrame();
                    const bias = this.shadowMap._pointBias;
                    const texelStepSize = this._scratchTexelStep;
                    texelStepSize.x = 1.0 / this.shadowMap._textureSize.x;
                    texelStepSize.y = 1.0 / this.shadowMap._textureSize.y;

                    return Cesium.Cartesian4.fromElements(
                        texelStepSize.x,
                        texelStepSize.y,
                        bias.depthBias,
                        bias.normalShadingSmooth,
                        this._scratchTexelBias
                    );
                },
                camera_projection_matrix: (this.lightCamera as Cesium.Camera).frustum
                    .projectionMatrix,
                camera_view_matrix: (this.lightCamera as Cesium.Camera).viewMatrix,
                helsing_viewDistance: () => {
                    return this.viewDistance;
                },
                helsing_nearDistance: () => {
                    return (this.lightCamera as Cesium.Camera).frustum.near;
                },
                helsing_visibleAreaColor: () => {
                    const c = this.visibleAreaColor;
                    return Cesium.Cartesian4.fromElements(
                        c.red,
                        c.green,
                        c.blue,
                        c.alpha,
                        this._scratchVisibleColor
                    );
                },
                helsing_invisibleAreaColor: () => {
                    const c = this.invisibleAreaColor;
                    return Cesium.Cartesian4.fromElements(
                        c.red,
                        c.green,
                        c.blue,
                        c.alpha,
                        this._scratchInvisibleColor
                    );
                },
            }, // 一个对象，其属性将用于设置着色器统一值。属性可以是常量值或函数。常量值也可以是 URI、数据 URI 或用作纹理的 HTML 元素。
        });
        this.postStage = this.viewer.scene.postProcessStages.add(postStage);
    }

    /**
     * @method 创建视锥线
     */
    private drawFrustumOutline() {
        const scratchRight = new Cesium.Cartesian3();
        const scratchRotation = new Cesium.Matrix3();
        const scratchOrientation = new Cesium.Quaternion();
        const direction = (this.lightCamera as Cesium.Camera).directionWC;
        const up = (this.lightCamera as Cesium.Camera).upWC;
        let right = (this.lightCamera as Cesium.Camera).rightWC;
        right = Cesium.Cartesian3.negate(right, scratchRight);
        const rotation = scratchRotation;
        Cesium.Matrix3.setColumn(rotation, 0, right, rotation);
        Cesium.Matrix3.setColumn(rotation, 1, up, rotation);
        Cesium.Matrix3.setColumn(rotation, 2, direction, rotation);
        const orientation = Cesium.Quaternion.fromRotationMatrix(rotation, scratchOrientation);

        const instance = new Cesium.GeometryInstance({
            geometry: new Cesium.FrustumOutlineGeometry({
                frustum: (this.lightCamera as Cesium.Camera).frustum,
                origin: this.viewPosition,
                orientation: orientation,
            }),
            id: Math.random().toString(36).substr(2),
            attributes: {
                color: Cesium.ColorGeometryInstanceAttribute.fromColor(Cesium.Color.YELLOWGREEN),
                show: new Cesium.ShowGeometryInstanceAttribute(true),
            },
        });

        this.frustumOutline = this.viewer.scene.primitives.add(
            new Cesium.Primitive({
                geometryInstances: [instance],
                appearance: new Cesium.PerInstanceColorAppearance({
                    flat: true,
                    translucent: false,
                }),
            })
        );
    }
    /**
     * @method 创建视网
     * 在实时绘制椭球实体时，其实不是一直创建entity，而是改变实体的方向(orientation)和改变椭球的半径(radii)
     */
    private drawSketch() {
        // 添加实例
        this.sketch = this.viewer.entities.add({
            name: 'sketch',
            position: new Cesium.CallbackProperty(() => {
                return this.viewPosition;
            }, false),
            orientation: new Cesium.CallbackProperty(() => {
                // 获取或设置相对于地形引力的方向，默认实体位置的东北向上
                return Cesium.Transforms.headingPitchRollQuaternion(
                    this.viewPosition,
                    Cesium.HeadingPitchRoll.fromDegrees(
                        this.viewHeading - this.horizontalViewAngle,
                        this.viewPitch,
                        0.0
                    )
                );
            }, false),
            ellipsoid: {
                // 获取或设置椭圆体
                radii: new Cesium.CallbackProperty(() => {
                    return new Cesium.Cartesian3(
                        this.viewDistance,
                        this.viewDistance,
                        this.viewDistance
                    );
                }, false),
                innerRadii: new Cesium.Cartesian3(2.0, 2.0, 2.0),
                minimumClock: Cesium.Math.toRadians(-this.horizontalViewAngle / 2),
                maximumClock: Cesium.Math.toRadians(this.horizontalViewAngle / 2),
                minimumCone: Cesium.Math.toRadians(this.verticalViewAngle + 7.75),
                maximumCone: Cesium.Math.toRadians(180 - this.verticalViewAngle - 7.75),
                fill: false,
                outline: true,
                subdivisions: 256,
                stackPartitions: 64,
                slicePartitions: 64,
                outlineColor: Cesium.Color.GHOSTWHITE.withAlpha(0.3),
            },
        });
    }

    /**
     * @method 获取偏航角
     */
    private getHeading(fromPosition: Cesium.Cartesian3, toPosition: Cesium.Cartesian3) {
        const finalPosition = new Cesium.Cartesian3();
        const matrix4 = Cesium.Transforms.eastNorthUpToFixedFrame(fromPosition);
        Cesium.Matrix4.inverse(matrix4, matrix4);
        Cesium.Matrix4.multiplyByPoint(matrix4, toPosition, finalPosition);
        Cesium.Cartesian3.normalize(finalPosition, finalPosition);
        return Cesium.Math.toDegrees(Math.atan2(finalPosition.x, finalPosition.y));
    }

    /**
     * @method 获取俯仰角
     */
    private getPitch(fromPosition: Cesium.Cartesian3, toPosition: Cesium.Cartesian3) {
        const finalPosition = new Cesium.Cartesian3();
        const matrix4 = Cesium.Transforms.eastNorthUpToFixedFrame(fromPosition);
        Cesium.Matrix4.inverse(matrix4, matrix4);
        Cesium.Matrix4.multiplyByPoint(matrix4, toPosition, finalPosition);
        Cesium.Cartesian3.normalize(finalPosition, finalPosition);
        return Cesium.Math.toDegrees(Math.asin(finalPosition.z));
    }
}

export default ViewShed;
