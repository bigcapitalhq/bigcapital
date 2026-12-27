export interface IOptionDTO {
  key: string;
  value: string | boolean | number;
  group: string;
}

export interface ISettingsDTO {
  options: IOptionDTO[];
}

/** Identifies a saved preference without carrying free text or credentials. */
export interface PreferenceChange {
  group: string;
  key: string;
  enabled?: boolean;
}

export interface PreferencesChangedPayload {
  changes: PreferenceChange[];
}

export const SETTINGS_PROVIDER = 'SETTINGS';

export enum PreferencesAction {
  Mutate = 'Mutate',
}
