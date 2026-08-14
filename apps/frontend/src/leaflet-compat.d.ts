import "leaflet";

declare module "leaflet" {
  interface Map {
    /** Leaflet accepts coordinate expressions at runtime; this keeps the typed map data concise. */
    fitBounds(bounds: LatLngExpression[], options?: FitBoundsOptions): this;
  }
}
