import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Đã xảy ra lỗi không mong muốn.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          displayMsg = `Lỗi đồng bộ cơ sở dữ liệu (${parsed.operationType || 'read'}): ${parsed.error}`;
        }
      } catch {
        // plain error message
      }
      return (
        <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E1DC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#3E2723]">
              Đã xảy ra sự cố hiển thị dữ liệu
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">{displayMsg}</p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] transition-colors"
              >
                Tải lại ứng dụng
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 text-sm font-medium border border-[#D6D3CD] text-[#3E2723] rounded-lg hover:bg-[#F6F5F2] transition-colors"
              >
                Thử tiếp tục
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
