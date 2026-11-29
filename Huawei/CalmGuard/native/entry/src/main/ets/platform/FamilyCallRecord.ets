import { common } from '@kit.AbilityKit';
import dataShare from '@ohos.data.dataShare';
import predicates from '@ohos.data.dataSharePredicates';

const PROVIDER = 'datashare:///com.ohos.calllogability';
const CALLS = PROVIDER + '/calls/calllog';

// OpenHarmony 6.0 call_records_handler.cpp writes times in epoch seconds. The row's "id"
// is a database primary key, not the telephony callId. Query only this observed party and slot.
export async function familyRecord(context: common.Context, number: string, slot: number,
  ringAt: number, endedAt: number): Promise<string> {
  const from = Math.floor(ringAt / 1000), end = Math.floor(endedAt / 1000);
  const filter = new predicates.DataSharePredicates();
  filter.equalTo('phone_number', number).and().equalTo('slot_id', slot).and().equalTo('call_direction', 0)
    .and().greaterThanOrEqualTo('create_time', from - 2).and().lessThanOrEqualTo('create_time', from + 1)
    .and().greaterThanOrEqualTo('end_time', end - 2).and().lessThanOrEqualTo('end_time', end + 1);
  const helper = await dataShare.createDataShareHelper(context, PROVIDER);
  try {
    const rows = await helper.query(CALLS, filter, ['answer_state', 'begin_time', 'talk_duration']);
    try {
      if (rows.rowCount === 0) return 'pending';
      if (rows.rowCount !== 1 || !rows.goToFirstRow()) return 'unknown';
      const status = rows.getLong(0);
      if (rows.getLong(1) !== 0 || rows.getLong(2) !== 0) return 'unknown';
      if (status === 0) return 'missed';
      // A local reject request can come from a system call controller. The record
      // has no provenance establishing an explicit tap by the owner.
      return status === 2 ? 'rejected' : 'unknown';
    } finally { rows.close(); }
  } finally { await helper.close(); }
}
