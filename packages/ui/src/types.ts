export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}
