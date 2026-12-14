export const REPORT_GROUP_BY = {
  DAY: 'DAY',
  WEEK: 'WEEK',
  MONTH: 'MONTH',
} as const;

export type ReportGroupBy =
  (typeof REPORT_GROUP_BY)[keyof typeof REPORT_GROUP_BY];
