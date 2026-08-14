import type { DesiredNetworkAccessState } from './billing-network-rule.logic.js'; import type { NetworkAccessStatus } from './network-access.logic.js';
export type ReconciliationAction='ENABLE'|'DISABLE'|'NONE';
/** Compares policy intent with observed PPPoE access; it deliberately has no control side effects. */
export function reconcileNetworkAccess(desired:DesiredNetworkAccessState,current:NetworkAccessStatus):ReconciliationAction{if(desired==='REVIEW_REQUIRED')return 'NONE';if(desired==='ACCESS_ELIGIBLE')return current==='DISABLED'?'ENABLE':'NONE';if(desired==='SUSPENSION_REQUIRED')return ['ACTIVE','AVAILABLE'].includes(current)?'DISABLE':'NONE';return 'NONE'}
