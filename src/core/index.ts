/**
 * 框架无关入口：Vue / 原生 TS / React 均可从此子路径引用，无需安装 React peer。
 * import { createMeasure, GridDataReader } from 'cesium-tools-fxt/core'
 */
export {
    GridDataReader,
    readGridHeaderFromFile,
    readGridDataFromFile,
    readGridFromFileInput,
    handleFileUpload,
    shouldFlipLatitudeRowsForCesium,
} from '@tools/radarLayer/index';

export { AnimatedRasterLayer } from '@tools/radarLayer/AnimatedRasterLayer';
export { HardEdgeRasterLayer } from '@tools/radarLayer/HardEdgeRasterLayer';
export { analyzeRadarCoverage } from '@tools/radarCoverage/index';
export type {
    RadarSite,
    RadarCoverageOptions,
    RadarCoverageCell,
    RadarCoverageResult,
} from '@tools/radarCoverage/index';

export { EarthProjection } from '@tools/earthProjection/index';
export { ContourAnalysis, computeContourSegments } from '@tools/contourAnalysis/index';
export type {
    ContourAnalysisOptions,
    ContourResult,
    ContourSegment,
    ContourVertex,
    ContourPoint,
} from '@tools/contourAnalysis/index';
export {
    ProfileAnalysis,
    sampleTerrainProfile,
    computeProfileStats,
} from '@tools/profileAnalysis/index';
export type {
    ProfileAnalysisOptions,
    ProfileResult,
    ProfileSample,
    ProfileStats,
} from '@tools/profileAnalysis/index';

export { useMeasure as createMeasure, useMeasure } from '@tools/measure/index';
export { useDrawing as createDrawing, useDrawing } from '@tools/draw/index';
export {
    useVisualFieldAnalysis as createVisualFieldAnalysis,
    useVisualFieldAnalysis,
} from '@tools/visualFieldAnalysis/index';
export {
    useVisibilityAnalysis as createVisibilityAnalysis,
    useVisibilityAnalysis,
} from '@tools/visibilityAnalysis/index';
export {
    useSlopeDirectionAnalysis as createSlopeDirectionAnalysis,
    useSlopeDirectionAnalysis,
} from '@tools/slopeDirectionAnalysis/index';
export {
    useTurntableSwing as createTurntableSwing,
    useTurntableSwing,
} from '@tools/turntableSwing/index';
export {
    default as createCesiumToolsEventBus,
    default as useCesiumToolsManage,
} from '@tools/eventTarget/index';

export type {
    GridHeader,
    GridFrame,
    LonLat,
    PolygonMask,
    MaskableGridResult,
} from '@tools/radarLayer/index';
export type {
    GridHeader as AnimatedRasterLayerHeader,
    AnimatedGridCellInfo,
    DynamicRasterInteractionOptions,
    RasterColorStop,
    PolygonMaskCoord,
    AnimatedRasterLayerOptions,
    AnimatedGridFrame,
} from '@tools/radarLayer/AnimatedRasterLayer';
export type {
    HardEdgeColorStop,
    HardEdgeGridHeader,
    HardEdgeRasterFrame,
    HardEdgeGridCellInfo,
    HardEdgeInteractionOptions,
    HardEdgeRasterLayerOptions,
} from '@tools/radarLayer/HardEdgeRasterLayer';
export type {
    GridDataHeader,
    GridData,
    ColorRule,
    ColorMode,
    EarthProjectionOptions,
} from '@tools/earthProjection/index';

export type {
    LabelOptions,
    AngleActiveOptions,
    AreaActiveOptions,
    LengthActiveOptions,
    BearingActiveOptions,
    BearingMeasurementResult,
    MeasurementActions,
    Measure,
} from '@tools/measure/index';
export type {
    DrawingActions,
    PrimitiveDrawingActions,
    EntityDrawingActions,
} from '@tools/draw/index';
export type {
    DrawingTypeEnum,
    Points,
    DrawingEntityOptions,
    CreatePrimitiveOptions,
    EditPrimitiveOptions,
    CreateEntityOptions,
} from '@tools/draw/type';
export type { VisualFieldAnalysis } from '@tools/visualFieldAnalysis/index';
export type { VisibilityAnalysisProps } from '@tools/visibilityAnalysis/index';
export type {
    SlopeDirectionAnalysis,
    SlopDerectionAnalysis,
} from '@tools/slopeDirectionAnalysis/index';
export type { TurntableSwingProps } from '@tools/turntableSwing/index';
