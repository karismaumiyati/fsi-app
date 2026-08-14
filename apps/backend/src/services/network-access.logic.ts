export type NetworkAccessStatus='ACTIVE'|'AVAILABLE'|'DISABLED'|'UNKNOWN';
/** Network access is derived only from the explicit PPPoE operational state. Billing is intentionally not an input. */
export function networkAccessStatus(pppoeStatus:string):NetworkAccessStatus{if(pppoeStatus==='ONLINE')return 'ACTIVE';if(pppoeStatus==='OFFLINE')return 'AVAILABLE';if(pppoeStatus==='MAINTENANCE')return 'DISABLED';return 'UNKNOWN'}
