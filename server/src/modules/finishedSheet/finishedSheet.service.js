/**
 * 成品细码单服务层。
 * 业务规则：
 *  - 保存为「整单覆盖」：事务内清空子表（发货组/栏段/卷行）后按 sort 重建
 *  - 发货组可空 customer_id = 未指定；删组时前端把组内卷的 shipGroupId 置空后一并提交
 *  - 复制单据：连发货组与卷归属一起复制，标题追加「副本」
 *  - 数值口径：米/公斤 DECIMAL(10,2) 原样存取，不做全站 3 位小数规范化（线下定稿版格式约束）
 */
import { getDb } from '../../db/index.js';
import { finishedSheetRepository } from './finishedSheet.repository.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { toNum, toNum0 } from '../../utils/http.js';

/** 单张单据的行数上限（防御性，避免误粘贴海量行拖垮保存） */
const MAX_ROLLS = 5000;

function decorateHeader(row) {
  if (!row) return row;
  return {
    id: toNum(row.id),
    title: row.title,
    sheetDate: row.sheet_date,
    note: row.note ?? null,
    density: toNum(row.density) ?? 1.02,
    customerColorId: toNum(row.customer_color_id),
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sectionCount: toNum0(row.section_count),
    rollCount: toNum0(row.roll_count),
    totalMeters: toNum(row.total_meters) ?? 0,
    totalKg: toNum(row.total_kg) ?? 0,
  };
}

function decorateGroup(row) {
  return {
    id: toNum(row.id),
    name: row.name,
    customerId: toNum(row.customer_id),
    customerName: row.customer_name ?? null,
    customerShortName: row.customer_short_name ?? null,
    remark: row.remark ?? null,
    sort: toNum0(row.sort),
  };
}

function decorateSection(row) {
  return {
    id: toNum(row.id),
    name: row.name,
    sectionDate: row.section_date ?? null,
    sort: toNum0(row.sort),
  };
}

function decorateRoll(row) {
  return {
    id: toNum(row.id),
    sectionId: toNum(row.section_id),
    rollNo: row.roll_no,
    meters: toNum(row.meters),
    kilograms: toNum(row.kilograms),
    isVoid: Number(row.is_void) === 1,
    shipGroupId: toNum(row.ship_group_id),
    sort: toNum0(row.sort),
  };
}

/** 把 rolls 挂进 sections，返回 API 嵌套结构 */
function assembleDetail(header, groups, sections, rolls) {
  const bySection = new Map();
  for (const r of rolls) {
    const sid = toNum(r.section_id);
    if (!bySection.has(sid)) bySection.set(sid, []);
    bySection.get(sid).push(decorateRoll(r));
  }
  return {
    ...decorateHeader(header),
    shipGroups: groups.map(decorateGroup),
    sections: sections.map((s) => ({
      ...decorateSection(s),
      rolls: bySection.get(toNum(s.id)) ?? [],
    })),
  };
}

export const finishedSheetService = {
  async list(query) {
    const { list, total } = await finishedSheetRepository.list(query);
    const ids = list.map((r) => toNum(r.id));
    const groups = await finishedSheetRepository.listShipGroupsBySheetIds(ids);
    const bySheet = new Map();
    for (const g of groups) {
      const sid = toNum(g.sheet_id);
      if (!bySheet.has(sid)) bySheet.set(sid, []);
      bySheet.get(sid).push(decorateGroup(g));
    }
    return {
      list: list.map((r) => ({
        ...decorateHeader(r),
        shipGroups: bySheet.get(toNum(r.id)) ?? [],
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  },

  async detail(id) {
    const header = await finishedSheetRepository.findRaw(id);
    if (!header) throw new NotFoundError('细码单不存在');
    const [groups, sections, rolls] = await Promise.all([
      finishedSheetRepository.findShipGroups(id),
      finishedSheetRepository.findSections(id),
      finishedSheetRepository.findRolls(id),
    ]);
    return assembleDetail(header, groups, sections, rolls);
  },

  /**
   * 新建：单事务内建 单头 + 发货组 + 栏段 + 卷行。
   * shipGroupId 引用本次提交里 shipGroups 数组的临时 id（前端 uid），
   * 落库时按数组顺序映射为真实主键。
   */
  async create(dto, createdBy = null) {
    const totalRolls = dto.sections.reduce((n, s) => n + s.rolls.length, 0);
    if (totalRolls > MAX_ROLLS) {
      throw new BusinessError(`单张细码单最多 ${MAX_ROLLS} 行，当前 ${totalRolls} 行`, ErrorCode.VALIDATION);
    }
    const db = getDb();
    const id = await db.transaction(async (tx) => {
      const sheetId = await finishedSheetRepository.create({ ...dto, createdBy }, tx);
      await this._rebuildChildren(sheetId, dto, tx);
      return sheetId;
    });
    return this.detail(id);
  },

  /** 覆盖保存：事务内清空子表重建；单头字段按需更新 */
  async update(id, dto) {
    const header = await finishedSheetRepository.findRaw(id);
    if (!header) throw new NotFoundError('细码单不存在');
    const totalRolls = dto.sections.reduce((n, s) => n + s.rolls.length, 0);
    if (totalRolls > MAX_ROLLS) {
      throw new BusinessError(`单张细码单最多 ${MAX_ROLLS} 行，当前 ${totalRolls} 行`, ErrorCode.VALIDATION);
    }
    const db = getDb();
    await db.transaction(async (tx) => {
      await finishedSheetRepository.updateHeader(id, dto, tx);
      await finishedSheetRepository.deleteChildren(id, tx);
      await this._rebuildChildren(id, dto, tx);
    });
    return this.detail(id);
  },

  /** 事务内重建发货组/栏段/卷行，返回 shipGroup 临时 id → 真实 id 映射 */
  async _rebuildChildren(sheetId, dto, tx) {
    const gidMap = new Map();
    for (let i = 0; i < (dto.shipGroups ?? []).length; i++) {
      const g = dto.shipGroups[i];
      const realId = await finishedSheetRepository.createShipGroup({
        sheetId,
        name: g.name,
        customerId: g.customerId ?? null,
        remark: g.remark ?? null,
        sort: i,
      }, tx);
      if (g.id !== undefined && g.id !== null) gidMap.set(String(g.id), realId);
      gidMap.set(`#${i}`, realId);
    }
    for (let si = 0; si < dto.sections.length; si++) {
      const s = dto.sections[si];
      const sectionId = await finishedSheetRepository.createSection({
        sheetId,
        name: s.name,
        sectionDate: s.sectionDate ?? null,
        sort: si,
      }, tx);
      for (let ri = 0; ri < s.rolls.length; ri++) {
        const r = s.rolls[ri];
        const shipGroupId = r.shipGroupId === undefined || r.shipGroupId === null
          ? null
          : (gidMap.get(String(r.shipGroupId)) ?? null);
        await finishedSheetRepository.createRoll({
          sectionId,
          rollNo: r.rollNo,
          meters: r.meters,
          kilograms: r.kilograms,
          isVoid: !!r.isVoid,
          shipGroupId,
          sort: ri,
        }, tx);
      }
    }
    return gidMap;
  },

  /** 复制单据：连发货组与卷归属一起复制 */
  async copy(id, createdBy = null) {
    const src = await this.detail(id);
    const db = getDb();
    const newId = await db.transaction(async (tx) => {
      const sheetId = await finishedSheetRepository.create({
        title: `${src.title} 副本`,
        sheetDate: src.sheetDate,
        note: src.note,
        density: src.density,
        customerColorId: src.customerColorId ?? null,
        createdBy,
      }, tx);

      const gidMap = new Map();
      for (let i = 0; i < src.shipGroups.length; i++) {
        const g = src.shipGroups[i];
        const realId = await finishedSheetRepository.createShipGroup({
          sheetId,
          name: g.name,
          customerId: g.customerId ?? null,
          remark: g.remark ?? null,
          sort: i,
        }, tx);
        gidMap.set(String(g.id), realId);
      }
      for (let si = 0; si < src.sections.length; si++) {
        const s = src.sections[si];
        const sectionId = await finishedSheetRepository.createSection({
          sheetId,
          name: s.name,
          sectionDate: s.sectionDate ?? null,
          sort: si,
        }, tx);
        for (let ri = 0; ri < s.rolls.length; ri++) {
          const r = s.rolls[ri];
          await finishedSheetRepository.createRoll({
            sectionId,
            rollNo: r.rollNo,
            meters: r.meters,
            kilograms: r.kilograms,
            isVoid: r.isVoid,
            shipGroupId: r.shipGroupId === null ? null : (gidMap.get(String(r.shipGroupId)) ?? null),
            sort: ri,
          }, tx);
        }
      }
      return sheetId;
    });
    return this.detail(newId);
  },

  async remove(id) {
    const header = await finishedSheetRepository.findRaw(id);
    if (!header) throw new NotFoundError('细码单不存在');
    await finishedSheetRepository.remove(id);
    return true;
  },
};

export default finishedSheetService;
