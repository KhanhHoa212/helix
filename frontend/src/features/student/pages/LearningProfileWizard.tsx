import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import axios from 'axios';
import { getLearningProfile, updateLearningProfile } from '../api/learningProfileApi';
import {
  useDeviceOptions,
  useLearningLevels,
  useScheduleOptions,
  useSkillAreas,
} from '../hooks/useProfileLookups';
import { Button } from '@/components/ui';
import { ROUTES } from '@/shared/constants';
import { cn } from '@/shared/utils/cn';
import { BookOpen, CalendarClock, MonitorSmartphone, Target, TriangleAlert } from 'lucide-react';

const profileSchema = z.object({
  preferredSchedule: z.array(z.string()).min(1, 'Vui lòng chọn ít nhất 1 lịch học phù hợp'),
  targetSkills: z.array(z.string()).min(1, 'Vui lòng chọn ít nhất 1 kỹ năng muốn cải thiện'),
  deviceAvailability: z.array(z.string()).min(1, 'Vui lòng cho biết thiết bị bạn có thể sử dụng'),
  learningGoals: z.string().min(10, 'Mục tiêu học tập cần ít nhất 10 ký tự').max(1000, 'Mục tiêu học tập quá dài'),
  selfAssessedLevel: z.string().min(1, 'Vui lòng đánh giá trình độ hiện tại của bạn'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const parseJsonStringArray = (jsonStr: string | null): string[] => {
  if (!jsonStr) return [];
  try {
    const parsed: unknown = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string | number => typeof x === 'string' || typeof x === 'number')
      .map((x) => String(x).trim())
      .filter((x) => x.length > 0);
  } catch {
    return [];
  }
};

const mapStoredSkillsToIds = (stored: string[], areas: { id: number; name: string }[]): string[] => {
  const byId = new Map(areas.map((a) => [String(a.id), String(a.id)]));
  const byName = new Map(areas.map((a) => [a.name.toLowerCase(), String(a.id)]));
  const mapped: string[] = [];
  for (const raw of stored) {
    if (byId.has(raw)) {
      mapped.push(raw);
    } else {
      const id = byName.get(raw.toLowerCase());
      if (id && !mapped.includes(id)) mapped.push(id);
    }
  }
  return mapped;
};

const extractErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    if (data?.message) return data.message;
  }
  return fallback;
};

export const LearningProfileWizard: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      preferredSchedule: [],
      targetSkills: [],
      deviceAvailability: [],
      learningGoals: '',
      selfAssessedLevel: '',
    },
  });

  const profileQuery = useQuery({
    queryKey: ['myProfile'],
    queryFn: getLearningProfile,
  });
  const skillAreasQuery = useSkillAreas();
  const learningLevelsQuery = useLearningLevels();
  const deviceOptionsQuery = useDeviceOptions();
  const scheduleOptionsQuery = useScheduleOptions();

  const [hasLegacyUnmappedSkills, setHasLegacyUnmappedSkills] = React.useState(false);

  const lookupsLoading =
    skillAreasQuery.isLoading ||
    learningLevelsQuery.isLoading ||
    deviceOptionsQuery.isLoading ||
    scheduleOptionsQuery.isLoading;

  const lookupsError =
    skillAreasQuery.isError ||
    learningLevelsQuery.isError ||
    deviceOptionsQuery.isError ||
    scheduleOptionsQuery.isError;

  const refetchLookups = () => {
    void skillAreasQuery.refetch();
    void learningLevelsQuery.refetch();
    void deviceOptionsQuery.refetch();
    void scheduleOptionsQuery.refetch();
  };

  React.useEffect(() => {
    const profile = profileQuery.data;
    const skillAreas = skillAreasQuery.data;
    if (profile === undefined || skillAreas === undefined) return;

    if (!profile) {
      return;
    }

    const storedSkills = parseJsonStringArray(profile.targetSkills);
    const mappedSkills = mapStoredSkillsToIds(storedSkills, skillAreas);
    setHasLegacyUnmappedSkills(storedSkills.length > 0 && mappedSkills.length === 0);

    reset({
      preferredSchedule: parseJsonStringArray(profile.preferredSchedule),
      targetSkills: mappedSkills,
      deviceAvailability: parseJsonStringArray(profile.deviceAvailability),
      learningGoals: profile.learningGoals || '',
      selfAssessedLevel: profile.selfAssessedLevel || '',
    });
  }, [profileQuery.data, skillAreasQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: updateLearningProfile,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['myProfile'] });
      if (data.isCompleted) {
        toast.success('Cập nhật hồ sơ học tập thành công!');
        navigate(ROUTES.STUDENT_DASHBOARD);
      } else {
        toast.info('Đã lưu hồ sơ, nhưng vẫn còn thiếu thông tin bắt buộc.');
      }
    },
    onError: (error: unknown) => {
      toast.error(extractErrorMessage(error, 'Cập nhật hồ sơ thất bại'));
    },
  });

  const onSubmit = (data: ProfileFormValues) => {
    // Target skills are canonical skill_area IDs (numbers) — see GET /api/skillareas.
    const skillIds = data.targetSkills.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
    updateMutation.mutate({
      preferredSchedule: JSON.stringify(data.preferredSchedule),
      targetSkills: JSON.stringify(skillIds),
      deviceAvailability: JSON.stringify(data.deviceAvailability),
      learningGoals: data.learningGoals,
      selfAssessedLevel: data.selfAssessedLevel,
    });
  };

  if (profileQuery.isLoading || lookupsLoading) {
    return (
      <div className="max-w-3xl mx-auto p-6 mt-10 bg-white rounded-2xl shadow-sm border border-slate-200 animate-pulse">
        <div className="h-7 w-64 bg-slate-100 rounded-lg" />
        <div className="h-4 w-96 max-w-full bg-slate-100 rounded-lg mt-3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-8">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 bg-slate-50 rounded-xl border border-slate-100" />
          ))}
        </div>
        <p className="text-center text-slate-400 text-sm mt-6">Đang tải hồ sơ và danh mục...</p>
      </div>
    );
  }

  if (profileQuery.isError) {
    return (
      <div className="max-w-3xl mx-auto p-6 mt-10 bg-white rounded-2xl shadow-sm border border-red-200 text-center space-y-4">
        <TriangleAlert className="w-8 h-8 text-red-500 mx-auto" />
        <h1 className="text-lg font-bold text-slate-800">Không tải được hồ sơ học tập</h1>
        <p className="text-sm text-slate-500">{extractErrorMessage(profileQuery.error, 'Vui lòng thử lại sau.')}</p>
        <Button type="button" onClick={() => void profileQuery.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  const profile = profileQuery.data ?? null;
  const skillAreas = skillAreasQuery.data ?? [];
  const learningLevels = learningLevelsQuery.data ?? [];
  const deviceOptions = deviceOptionsQuery.data ?? [];
  const scheduleOptions = scheduleOptionsQuery.data ?? [];

  const isLookupEmpty =
    skillAreas.length === 0 || learningLevels.length === 0 || deviceOptions.length === 0 || scheduleOptions.length === 0;
  const canSubmit = !lookupsError && !isLookupEmpty && !updateMutation.isPending;

  return (
    <div className="max-w-3xl mx-auto p-6 mt-10 bg-white rounded-2xl shadow-sm border border-slate-200">
      <div className="mb-8 border-b border-slate-100 pb-6">
        <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-brand-600" />
          {profile?.isCompleted ? 'Chỉnh sửa Hồ sơ Học tập' : 'Hoàn thiện Hồ sơ Học tập'}
        </h1>
        <p className="text-slate-500 mt-2 text-sm">
          Vui lòng cung cấp thông tin chi tiết để hệ thống và Mentor có thể hỗ trợ bạn tốt nhất.
        </p>
      </div>

      {lookupsError && (
        <div className="mb-6 p-4 rounded-xl border border-red-200 bg-red-50 flex items-start gap-3">
          <TriangleAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold text-red-700">Không tải được danh mục (kỹ năng / trình độ / lịch học / thiết bị).</p>
            <p className="text-red-600 mt-1">Các lựa chọn dưới đây có thể thiếu. Vui lòng thử lại trước khi lưu.</p>
            <button
              type="button"
              onClick={refetchLookups}
              className="mt-2 text-sm font-bold text-red-700 underline underline-offset-2 hover:text-red-800"
            >
              Tải lại danh mục
            </button>
          </div>
        </div>
      )}

      {hasLegacyUnmappedSkills && (
        <div className="mb-6 p-4 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-800">
          Hồ sơ cũ của bạn có kỹ năng không còn khớp với danh mục hiện tại (dữ liệu lưu theo tên cũ).
          Vui lòng chọn lại kỹ năng theo danh sách mới (lưu theo mã kỹ năng chuẩn).
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        {/* Lịch học mong muốn — nguồn động GET /api/lookups/schedule-options */}
        <div className="space-y-3">
          <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-slate-500" />
            Lịch học mong muốn (Có thể chọn nhiều)
          </label>
          {scheduleOptions.length === 0 ? (
            <p className="text-sm text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4">
              Chưa có khung lịch học khả dụng. Vui lòng liên hệ Coordinator để bổ sung trước khi hoàn thiện hồ sơ.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {scheduleOptions.map((opt) => (
                <label
                  key={opt.value}
                  className={cn(
                    'flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors',
                  )}
                >
                  <input
                    type="checkbox"
                    value={opt.value}
                    {...register('preferredSchedule')}
                    className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                    disabled={updateMutation.isPending}
                  />
                  <span className="text-sm font-medium text-slate-700">{opt.label}</span>
                </label>
              ))}
            </div>
          )}
          {errors.preferredSchedule && (
            <p className="text-red-500 text-xs mt-1 font-medium">{errors.preferredSchedule.message}</p>
          )}
        </div>

        {/* Thiết bị học tập — nguồn động GET /api/lookups/device-options */}
        <div className="space-y-3">
          <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <MonitorSmartphone className="w-4 h-4 text-slate-500" />
            Thiết bị & Điều kiện học tập (Có thể chọn nhiều)
          </label>
          {deviceOptions.length === 0 ? (
            <p className="text-sm text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4">
              Chưa có danh mục thiết bị. Vui lòng thử tải lại hoặc liên hệ quản trị viên.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {deviceOptions.map((opt) => (
                <label
                  key={opt.value}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    value={opt.value}
                    {...register('deviceAvailability')}
                    className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                    disabled={updateMutation.isPending}
                  />
                  <span className="text-sm font-medium text-slate-700">{opt.label}</span>
                </label>
              ))}
            </div>
          )}
          {errors.deviceAvailability && (
            <p className="text-red-500 text-xs mt-1 font-medium">{errors.deviceAvailability.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Trình độ hiện tại — nguồn động GET /api/lookups/learning-levels */}
          <div className="space-y-3">
            <label className="block text-sm font-bold text-slate-800">
              Trình độ Tiếng Anh hiện tại (Tự đánh giá)
            </label>
            <select
              {...register('selfAssessedLevel')}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-slate-50"
              disabled={updateMutation.isPending || learningLevels.length === 0}
            >
              <option value="">-- Vui lòng chọn --</option>
              {learningLevels.map((level) => (
                <option key={level.value} value={level.value} title={level.description}>
                  {level.label}
                </option>
              ))}
            </select>
            {learningLevels.length === 0 && (
              <p className="text-xs text-slate-500">Chưa có danh mục trình độ. Vui lòng thử tải lại.</p>
            )}
            {errors.selfAssessedLevel && (
              <p className="text-red-500 text-xs mt-1 font-medium">{errors.selfAssessedLevel.message}</p>
            )}
          </div>

          {/* Kỹ năng muốn cải thiện — nguồn động GET /api/skillareas (lưu theo ID) */}
          <div className="space-y-3">
            <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-slate-500" />
              Kỹ năng ưu tiên cải thiện
            </label>
            {skillAreas.length === 0 ? (
              <p className="text-sm text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4">
                Chưa có danh mục kỹ năng. Vui lòng liên hệ Coordinator để bổ sung Skill Areas.
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {skillAreas.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:border-brand-300 transition-colors"
                  >
                    <input
                      type="checkbox"
                      value={String(opt.id)}
                      {...register('targetSkills')}
                      className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                      disabled={updateMutation.isPending}
                    />
                    <span className="text-sm font-medium text-slate-700">{opt.name}</span>
                  </label>
                ))}
              </div>
            )}
            {errors.targetSkills && (
              <p className="text-red-500 text-xs mt-1 font-medium">{errors.targetSkills.message}</p>
            )}
          </div>
        </div>

        {/* Mục tiêu học tập */}
        <div className="space-y-3">
          <label className="block text-sm font-bold text-slate-800">
            Mục tiêu học tập cụ thể
          </label>
          <textarea
            {...register('learningGoals')}
            rows={4}
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-slate-50"
            placeholder="Ví dụ: Đạt IELTS 6.5 để thi đại học, có thể giao tiếp cơ bản với người nước ngoài..."
            disabled={updateMutation.isPending}
          />
          {errors.learningGoals && (
            <p className="text-red-500 text-xs mt-1 font-medium">{errors.learningGoals.message}</p>
          )}
        </div>

        <div className="flex justify-end pt-6 border-t border-slate-100">
          <Button
            type="submit"
            isLoading={updateMutation.isPending}
            disabled={!canSubmit}
            title={!canSubmit ? 'Danh mục chưa sẵn sàng — vui lòng tải lại và đợi đủ dữ liệu.' : undefined}
          >
            Lưu hồ sơ
          </Button>
        </div>
      </form>
    </div>
  );
};

export default LearningProfileWizard;