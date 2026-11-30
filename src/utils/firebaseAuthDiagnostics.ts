export type AuthErrorCategory =
  | 'unauthorized-domain'
  | 'popup-blocked'
  | 'popup-closed'
  | 'operation-not-allowed'
  | 'network-failed'
  | 'unknown';

export interface ClassifiedGoogleAuthError {
  category: AuthErrorCategory;
  code: string;
  title: string;
  message: string;
  currentHostname: string;
  missingDomain: string | null;
  troubleshootingSteps: string[];
}

export interface DomainAuthorizationStatus {
  checked: boolean;
  fetchFailed?: boolean;
  normalizedHostname: string;
  isAuthorized: boolean;
  missingDomain: string | null;
  authorizedDomains: string[];
  checkedAt: string;
}

export function normalizeHostname(hostname: string): string {
  return String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];
}

export function extractFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) {
      return code.trim();
    }
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = /\b(auth\/[a-z0-9-]+)\b/i.exec(msg);
  return match ? match[1].toLowerCase() : 'auth/unknown';
}

export function evaluateDomainAuthorization(
  currentHostname: string,
  authorizedDomains: string[],
  checkedAt: string = new Date().toISOString()
): DomainAuthorizationStatus {
  const normalizedHostname = normalizeHostname(currentHostname);
  const normalizedList = authorizedDomains
    .map((d) => normalizeHostname(d))
    .filter(Boolean);
  const uniqueList = Array.from(new Set(normalizedList));
  const isAuthorized = Boolean(
    normalizedHostname && uniqueList.some((d) => d === normalizedHostname)
  );

  return {
    checked: true,
    fetchFailed: false,
    normalizedHostname,
    isAuthorized,
    missingDomain: normalizedHostname && !isAuthorized ? normalizedHostname : null,
    authorizedDomains: uniqueList,
    checkedAt,
  };
}

export function classifyGoogleSignInError(
  err: unknown,
  currentHostname: string
): ClassifiedGoogleAuthError {
  const code = extractFirebaseAuthErrorCode(err);
  const host = normalizeHostname(currentHostname) || 'domain-hien-tai';

  if (code === 'auth/unauthorized-domain') {
    return {
      category: 'unauthorized-domain',
      code,
      title: `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication`,
      message: `Không thể đăng nhập Google vì tên miền đang truy cập ("${host}") chưa nằm trong danh sách Authorized domains của dự án Firebase.`,
      currentHostname: host,
      missingDomain: host,
      troubleshootingSteps: [
        `Mở Firebase Console → Authentication → Settings → Authorized domains.`,
        `Nhấn "Add domain" và thêm chính xác tên miền: ${host}`,
        `Nhấn lưu, tải lại trang web và thực hiện đăng nhập Google lại.`,
      ],
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      category: 'popup-blocked',
      code,
      title: 'Trình duyệt đang chặn cửa sổ đăng nhập Google (Popup)',
      message:
        'Trình duyệt đã chặn cửa sổ bật lên (Popup) để xác thực tài khoản Google. Vui lòng cho phép Popup đối với trang web này rồi thử lại.',
      currentHostname: host,
      missingDomain: null,
      troubleshootingSteps: [
        'Nhấn biểu tượng chặn cửa sổ bật lên trên thanh địa chỉ trình duyệt.',
        'Chọn "Luôn cho phép cửa sổ bật lên và chuyển hướng" cho trang web này.',
        'Nhấn lại nút "Đăng nhập Google & Đồng bộ ngay".',
      ],
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      category: 'popup-closed',
      code,
      title: 'Cửa sổ đăng nhập Google đã đóng trước khi hoàn tất',
      message: 'Bạn đã đóng cửa sổ chọn tài khoản Google hoặc thao tác bị hủy ngang.',
      currentHostname: host,
      missingDomain: null,
      troubleshootingSteps: [
        'Nhấn lại nút "Đăng nhập Google & Đồng bộ ngay" và hoàn tất chọn tài khoản Google.',
      ],
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      category: 'operation-not-allowed',
      code,
      title: 'Phương thức đăng nhập Google chưa được bật trên Firebase',
      message:
        'Nhà cung cấp Google Sign-In chưa được kích hoạt trong Firebase Authentication của dự án.',
      currentHostname: host,
      missingDomain: null,
      troubleshootingSteps: [
        'Mở Firebase Console → Authentication → Sign-in method.',
        'Bật nhà cung cấp Google và kiểm tra Support email hợp lệ.',
      ],
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      category: 'network-failed',
      code,
      title: 'Lỗi kết nối mạng tới máy chủ xác thực Google/Firebase',
      message:
        'Không thể kết nối máy chủ Firebase Authentication. Vui lòng kiểm tra kết nối Internet hoặc tường lửa.',
      currentHostname: host,
      missingDomain: null,
      troubleshootingSteps: [
        'Kiểm tra kết nối mạng và thử tải lại trang.',
        'Bảo đảm trình duyệt không chặn các tên miền googleapis.com hoặc firebaseapp.com.',
      ],
    };
  }

  const rawMsg = err instanceof Error ? err.message : 'Lỗi không xác định';
  return {
    category: 'unknown',
    code,
    title: 'Không thể đăng nhập Google',
    message: `Không thể đăng nhập Google (${rawMsg}).`,
    currentHostname: host,
    missingDomain: null,
    troubleshootingSteps: [
      'Kiểm tra cấu hình Firebase Authentication và thử đăng nhập lại.',
    ],
  };
}
