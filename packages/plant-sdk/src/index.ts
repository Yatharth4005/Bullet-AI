import './styles.css'

export type { TagValue, Quality, TagSample, TagMeta, HistoryPoint } from './protocol'
export { plantClient, PlantClient, type ConnectionStatus } from './client'
export {
  useTag,
  useTagNumber,
  useTags,
  useTagList,
  useTagHistory,
  useConnection,
  toNumber,
  type TagState,
  type TrendPoint,
  type HistoryOptions,
} from './hooks'
export {
  evaluateLimits,
  describeLimit,
  formatValue,
  formatClock,
  formatAge,
  type Limits,
  type LimitState,
} from './format'
export {
  Panel,
  StatusLamp,
  StateChip,
  StatusIcon,
  ConnectionBadge,
  type PanelProps,
  type StatusLampProps,
  type StatusLampState,
  type Status,
} from './widgets/basic'
export { ValueTile, Sparkline, Meter, Gauge, Tank, type ValueTileProps, type SparklineProps } from './widgets/values'
export { TrendChart, type TrendChartProps, type TrendSeries } from './widgets/TrendChart'
export { AlarmList, type AlarmListProps, type AlarmRule } from './widgets/AlarmList'
