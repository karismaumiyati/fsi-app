export type Coordinates = { latitude?: number; longitude?: number };
export const DEFAULT_MAP_CENTER: [number, number] = [-6.9147, 107.6098];
export const validCoordinates = (value: Coordinates) => Number.isFinite(value.latitude) && Number.isFinite(value.longitude) && value.latitude! >= -90 && value.latitude! <= 90 && value.longitude! >= -180 && value.longitude! <= 180;
