// Cau hinh Admin duoc sua (platform_settings). Chi khoa trong danh sach nay — cac khoa khac (bo cuc truyen,
// gioi han chu cho AI...) la cau hinh su pham / ky thuat, sua sai lam hong luong sinh truyen.
// Ham thuan.

const int = (min, max) => ({ type: 'int', min, max });

export const SETTINGS_REGISTRY = {
  'ai_cost.story_text.short': {
    group: 'ai', label: 'Credit cho truyện AI ngắn', unit: 'credit', ...int(0, 100), default: 1,
    hint: 'Theo độ dài truyện (số trang ở story_layout.short). Trừ khi bắt đầu viết, hoàn lại nếu lỗi. 0 = miễn phí.',
  },
  'ai_cost.story_text.medium': {
    group: 'ai', label: 'Credit cho truyện AI vừa', unit: 'credit', ...int(0, 100), default: 2,
    hint: 'Theo độ dài truyện (số trang ở story_layout.medium). Chỉ áp dụng cho lần viết mới.',
  },
  'ai_cost.story_text.long': {
    group: 'ai', label: 'Credit cho truyện AI dài', unit: 'credit', ...int(0, 100), default: 3,
    hint: 'Theo độ dài truyện (số trang ở story_layout.long). Chỉ áp dụng cho lần viết mới.',
  },
  'ai_cost.character_portrait': {
    group: 'ai', label: 'Credit cho một chân dung nhân vật AI', unit: 'credit', ...int(0, 100), default: 1,
    hint: 'Chân dung dùng làm ảnh tham chiếu cho tranh của mọi truyện. Hoàn lại nếu vẽ lỗi.',
  },
  'ai_cost.scene_image': {
    group: 'ai', label: 'Credit cho một tranh cảnh AI', unit: 'credit', ...int(0, 100), default: 1,
    hint: 'Mỗi truyện tối đa 4 cảnh. Trừ khi bắt đầu vẽ, hoàn lại nếu lỗi.',
  },
  'ai_cost.page_rewrite_pack': {
    group: 'ai', label: 'Credit cho một gói thêm lượt nhờ AI sửa trang', unit: 'credit', ...int(1, 100), default: 1,
  },
  'limits.page_rewrite_per_day': {
    group: 'ai', label: 'Lượt nhờ AI sửa trang miễn phí mỗi ngày', unit: 'lượt', ...int(0, 100), default: 5,
  },
  'limits.page_rewrite_pack_size': {
    group: 'ai', label: 'Số lượt trong một gói mua thêm', unit: 'lượt', ...int(1, 100), default: 5,
  },
  'finance.usd_vnd': {
    group: 'ai', label: 'Tỉ giá quy đổi chi phí AI', unit: 'đ / 1 USD', ...int(15_000, 40_000), default: 26_000,
    hint: 'Chi phí nhà cung cấp AI ghi bằng USD; chỉ dùng cho báo cáo.',
  },
  'market.seller_share_rate': {
    group: 'market', label: 'Phần người bán nhận', unit: '%', type: 'rate', min: 0.5, max: 0.95, default: 0.8,
    hint: 'Chốt vào từng đơn lúc mua; đổi chỉ áp dụng cho đơn mới.',
  },
  'market.earning_hold_days': {
    group: 'market', label: 'Số ngày giữ doanh thu trước khi rút được', unit: 'ngày', ...int(1, 30), default: 3,
    hint: 'Phải lớn hơn hoặc bằng thời hạn yêu cầu hoàn tiền.',
  },
  'market.refund_window_days': {
    group: 'market', label: 'Thời hạn yêu cầu hoàn tiền', unit: 'ngày', ...int(1, 30), default: 3,
    hint: 'Tính từ lúc thanh toán. Không vượt số ngày giữ doanh thu.',
  },
  'market.min_withdrawal_vnd': {
    group: 'market', label: 'Mức rút tối thiểu', unit: 'đ', ...int(10_000, 10_000_000), default: 50_000,
  },
  'moderation.report_threshold': {
    group: 'moderation', label: 'Số phụ huynh báo cáo trong 24 giờ để tự tạm gỡ', unit: 'người', ...int(1, 50), default: 3,
  },
  'moderation.strike_limit': {
    group: 'moderation', label: 'Số cảnh cáo còn hiệu lực thì khoá tài khoản bán', unit: 'cảnh cáo', ...int(1, 10), default: 3,
  },
  'moderation.strike_valid_days': {
    group: 'moderation', label: 'Thời hạn hiệu lực của cảnh cáo', unit: 'ngày', ...int(7, 365), default: 90,
  },
  'moderation.ai_violation_limit': {
    group: 'moderation', label: 'Số lần nội dung bị chặn thì tự khoá quyền dùng AI', unit: 'lần', ...int(1, 50), default: 5,
    hint: 'Tính cả lần bị chặn từ khoá lẫn lần AI từ chối nội dung, trong khoảng thời gian bên dưới.',
  },
  'moderation.ai_violation_window_hours': {
    group: 'moderation', label: 'Khoảng thời gian đếm lần bị chặn', unit: 'giờ', ...int(1, 168), default: 24,
  },
  'moderation.ai_block_days': {
    group: 'moderation', label: 'Thời gian tự khoá quyền dùng AI', unit: 'ngày', ...int(1, 30), default: 1,
    hint: 'Phụ huynh vẫn đọc truyện và tự viết được. Chuyên gia sư phạm có thể mở khoá sớm.',
  },
  'moderation.audit_per_week': {
    group: 'moderation', label: 'Số truyện kiểm tra ngẫu nhiên mỗi tuần', unit: 'truyện', ...int(1, 50), default: 3,
  },
  'limits.free_max_children': {
    group: 'account', label: 'Số bé tối đa (tài khoản Miễn phí)', unit: 'bé', ...int(1, 20), default: 1,
  },
  'limits.free_max_characters': {
    group: 'account', label: 'Số nhân vật tối đa (tài khoản Miễn phí)', unit: 'nhân vật', ...int(1, 200), default: 5,
  },
  'limits.family_max_children': {
    group: 'account', label: 'Số bé tối đa (tài khoản Gia đình)', unit: 'bé', ...int(1, 20), default: 3,
    hint: 'Tài khoản Gia đình = đã mua ít nhất một gói credit có phí (mở vĩnh viễn, kèm quyền đăng bán).',
  },
  'limits.family_max_characters': {
    group: 'account', label: 'Số nhân vật tối đa (tài khoản Gia đình)', unit: 'nhân vật', ...int(1, 200), default: 20,
  },
  'limits.story_max_characters': {
    group: 'account', label: 'Số nhân vật tối đa trong một truyện', unit: 'nhân vật', ...int(1, 10), default: 5,
    hint: 'Áp dụng khi tạo truyện / đổi nhân vật; truyện cũ nhiều hơn vẫn giữ nguyên.',
  },
};

export const SETTING_GROUPS = {
  ai: 'Chi phí AI',
  market: 'Chợ truyện & hoàn tiền',
  moderation: 'Giám sát nội dung',
  account: 'Quyền tài khoản',
};

/** Gia tri moi hop le? Tra thong bao loi tieng Viet, hoac null. `all` = gia tri hien tai moi khoa (rang buoc cheo). */
export function settingError(key, value, all = {}) {
  const def = SETTINGS_REGISTRY[key];
  if (!def) return 'Khoá cấu hình này không được sửa ở đây.';
  if (typeof value !== 'number' || Number.isNaN(value)) return `${def.label}: phải là số.`;
  if (def.type === 'int' && !Number.isInteger(value)) return `${def.label}: phải là số nguyên.`;
  if (value < def.min || value > def.max) {
    const show = (v) => (def.type === 'rate' ? `${Math.round(v * 100)}%` : `${v}`);
    return `${def.label}: trong khoảng ${show(def.min)}–${show(def.max)}.`;
  }
  const hold = key === 'market.earning_hold_days' ? value : all['market.earning_hold_days'];
  const window = key === 'market.refund_window_days' ? value : all['market.refund_window_days'];
  if (hold != null && window != null && window > hold) {
    return 'Thời hạn hoàn tiền không được dài hơn số ngày giữ doanh thu (tiền hoàn lấy lại từ doanh thu đang giữ).';
  }
  return null;
}

/** rows [{ key, value, updatedAt, updater }] -> danh sach theo registry (thieu dong -> gia tri mac dinh). */
export function describeSettings(rows) {
  const map = new Map(rows.map((r) => [r.key, r]));
  return Object.entries(SETTINGS_REGISTRY).map(([key, def]) => {
    const row = map.get(key);
    return {
      key,
      group: def.group,
      label: def.label,
      hint: def.hint ?? null,
      unit: def.unit,
      type: def.type,
      min: def.min,
      max: def.max,
      value: row ? Number(row.value) : def.default,
      isDefault: !row,
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updater?.fullName ?? null,
    };
  });
}
