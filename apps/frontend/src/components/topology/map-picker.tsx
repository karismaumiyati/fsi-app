import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import { DEFAULT_MAP_CENTER, type Coordinates, validCoordinates } from "./coordinates";

export { DEFAULT_MAP_CENTER, validCoordinates } from "./coordinates";

export function MapPicker({ value, onChange }: { value: Coordinates; onChange: (value: Required<Coordinates>) => void }) {
  const host = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), marker = useRef<L.Marker | null>(null), located = useRef(false), onChangeRef = useRef(onChange), [locationError,setLocationError]=useState("");
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  const setMarker = (latitude: number, longitude: number, pan = true) => {
    if (!map.current) return;
    const latLng: L.LatLngExpression = [latitude, longitude];
    if (!marker.current) marker.current = L.marker(latLng, { draggable: true }).addTo(map.current).on("dragend", () => { const p = marker.current!.getLatLng(); onChangeRef.current({ latitude: p.lat, longitude: p.lng }); });
    else marker.current.setLatLng(latLng);
    if (pan) map.current.panTo(latLng);
  };
  useEffect(() => {
    if (!host.current || map.current) return;
    const initial = validCoordinates(value) ? [value.latitude!, value.longitude!] as L.LatLngTuple : DEFAULT_MAP_CENTER;
    const instance = L.map(host.current).setView(initial, validCoordinates(value) ? 15 : 13);
    map.current = instance;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(instance);
    instance.on("click", (event: L.LeafletMouseEvent) => onChangeRef.current({ latitude: event.latlng.lat, longitude: event.latlng.lng }));
    if (validCoordinates(value)) setMarker(value.latitude!, value.longitude!, false);
    else if (!located.current && navigator.geolocation) { located.current = true; navigator.geolocation.getCurrentPosition(position => instance.setView([position.coords.latitude,position.coords.longitude],15), () => undefined, { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }); }
    return () => { instance.remove(); map.current = null; marker.current = null; };
  }, []);
  useEffect(() => { if (validCoordinates(value)) setMarker(value.latitude!, value.longitude!); }, [value.latitude, value.longitude]);
  const useMyLocation=()=>{if(!navigator.geolocation){setLocationError("Lokasi perangkat tidak tersedia. Pilih titik langsung pada peta.");return}navigator.geolocation.getCurrentPosition(position=>{setLocationError("");setMarker(position.coords.latitude,position.coords.longitude);onChange({latitude:position.coords.latitude,longitude:position.coords.longitude})},()=>setLocationError("Lokasi saya tidak dapat diakses. Pilih titik langsung pada peta."),{enableHighAccuracy:false,timeout:5000,maximumAge:300000})};
  const latitude=validCoordinates(value)?value.latitude!.toFixed(6):"",longitude=validCoordinates(value)?value.longitude!.toFixed(6):"";
  return <section className="map-picker"><div className="map-picker-coordinates"><label>Latitude<input aria-label="Latitude (otomatis dari peta)" readOnly value={latitude} placeholder="Pilih titik pada peta"/></label><label>Longitude<input aria-label="Longitude (otomatis dari peta)" readOnly value={longitude} placeholder="Pilih titik pada peta"/></label></div><div className="map-picker-head"><div><h3>Lokasi di Peta</h3><small>Klik peta untuk memilih lokasi, lalu geser marker untuk menyesuaikan.</small></div><button type="button" className="secondary" onClick={useMyLocation}>Gunakan Lokasi Saya</button></div><div ref={host} className="map-picker-canvas"/>{locationError&&<p className="map-picker-error">{locationError}</p>}<p>Lokasi terpilih: <b>{validCoordinates(value) ? `Latitude: ${latitude}  -  Longitude: ${longitude}` : "Belum dipilih - klik peta untuk memilih lokasi."}</b></p></section>;
}
