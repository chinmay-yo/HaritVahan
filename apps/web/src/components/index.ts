// Public API of the shared, domain-neutral component layer. Feature modules import from here only.
export { AppShell } from "./AppShell";
export type { NavItem } from "./AppShell";
export { PageHeader, Panel, KpiTile } from "./layout";
export type { PanelProps, KpiTileProps } from "./layout";
export { DataTable, toCsv } from "./DataTable";
export type { Column, DataTableProps } from "./DataTable";
export { FilterBar, ChartFrame } from "./frame";
export type { FilterDef, ChartContext, ChartFrameProps } from "./frame";
export { SourceBadge, ProvenanceBadge, StatusLabel } from "./badges";
export { EmptyState, ErrorState, Skeleton, Notice, QueryBoundary } from "./states";
export { DetailDrawer, DrawerSection, ConfirmDialog, ToastProvider, useToast } from "./overlay";
export { Button, Field, Select, TextInput, TextArea, Toggle, Tabs, Segmented, KeyValue } from "./controls";
export type { Option, TabDef } from "./controls";
export { BarList, ShareBar, Diverging, RangePlot, Waterfall, Histogram, TrendLine, Heatmap } from "./charts/charts";
export type { Tone, BarItem, ShareSegment, DivergingItem, RangeRow, WaterfallStep, HistMarker, TrendPoint } from "./charts/charts";
