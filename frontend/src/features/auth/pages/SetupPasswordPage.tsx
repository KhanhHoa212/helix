import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, LockKeyhole, ArrowRight } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import client from "@/shared/api/client";
import { normalizeApiError } from "@/shared/api/apiError";

export default function SetupPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Không tìm thấy mã kích hoạt trong đường dẫn. Vui lòng bấm vào liên kết trong email được gửi cho bạn.");
      return;
    }

    if (password.length < 8) {
      setError("Mật khẩu phải có ít nhất 8 ký tự.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setLoading(true);
    try {
      await client.post("/auth/setup-password", {
        token,
        password,
      });
      setSuccess(true);
    } catch (err) {
      const normalized = normalizeApiError(
        err,
        "Không thể thiết lập mật khẩu. Liên kết có thể đã hết hạn hoặc không hợp lệ.",
      );
      setError(normalized.message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout
        title="Kích hoạt tài khoản"
        note="Thiết lập mật khẩu lần đầu để truy cập hệ thống HELIX"
      >
        <div className="space-y-4">
          <InlineNotice tone="danger" title="Liên kết không hợp lệ">
            Đường dẫn kích hoạt thiếu tham số xác thực. Vui lòng kiểm tra lại email hoặc liên hệ Quản trị viên để được hỗ trợ.
          </InlineNotice>
          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-sm font-bold text-accent-700 hover:underline"
            >
              Quay lại trang Đăng nhập
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout
        title="Kích hoạt thành công!"
        note="Tài khoản học viên của bạn đã sẵn sàng"
      >
        <div className="space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={36} />
          </div>

          <div className="space-y-2">
            <p className="text-sm text-ink-muted">
              Mật khẩu của bạn đã được thiết lập thành công. Bây giờ bạn có thể đăng nhập bằng email và mật khẩu mới để bắt đầu hành trình học tập.
            </p>
          </div>

          <Button
            variant="primary"
            icon={ArrowRight}
            onClick={() => navigate("/login")}
            className="w-full"
          >
            Đăng nhập ngay
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Thiết lập mật khẩu"
      note="Nhập mật khẩu mới cho tài khoản học viên HELIX của bạn"
    >
      <div className="space-y-4">
        {error && (
          <InlineNotice tone="danger" title="Lỗi thiết lập mật khẩu">
            {error}
          </InlineNotice>
        )}

        <form onSubmit={handleSubmit} className="grid gap-[18px]">
          <Field label="Mật khẩu mới" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <Field label="Xác nhận mật khẩu" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                tabIndex={-1}
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <p className="text-xs text-ink-muted">
            • Mật khẩu tối thiểu 8 ký tự.<br />
            • Liên kết kích hoạt này có hiệu lực trong 72 giờ và chỉ sử dụng một lần.
          </p>

          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            className="w-full mt-2"
          >
            {loading ? "Đang xử lý..." : "Kích hoạt tài khoản"}
          </Button>

          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Quay lại trang Đăng nhập
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
