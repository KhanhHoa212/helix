import React from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { getMyProfile, updateMyProfile } from '../api/studentProfileApi';
import { Button, Input } from '@/components/ui';

const profileSchema = z.object({
  preferredSchedule: z.string().min(1, 'Please select your preferred schedule'),
  learningGoals: z.string().min(10, 'Learning goals must be at least 10 characters').max(1000, 'Learning goals are too long'),
  selfAssessedLevel: z.string().min(1, 'Please select your self-assessed level'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export const LearningProfileWizard: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      preferredSchedule: '',
      learningGoals: '',
      selfAssessedLevel: '',
    },
  });

  const { data: profile, isLoading } = useQuery({
    queryKey: ['myProfile'],
    queryFn: getMyProfile,
  });

  React.useEffect(() => {
    if (profile) {
      let scheduleStr = profile.preferredSchedule;
      try {
        const parsed = JSON.parse(profile.preferredSchedule);
        if (parsed?.note) {
          scheduleStr = parsed.note;
        }
      } catch {
        // ignore
      }

      reset({
        preferredSchedule: scheduleStr,
        learningGoals: profile.learningGoals || '',
        selfAssessedLevel: profile.selfAssessedLevel || '',
      });
    }
  }, [profile, reset]);

  const updateMutation = useMutation({
    mutationFn: updateMyProfile,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['myProfile'] });
      if (data.isCompleted) {
        toast.success('Profile completed successfully!');
        // Ideally navigate to Placement Test next, but for now Student Dashboard
        navigate('/student/dashboard');
      } else {
        toast.info('Profile saved, but missing required fields.');
      }
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to update profile');
    },
  });

  const onSubmit = (data: ProfileFormValues) => {
    // For MVP, we pass the schedule as a raw JSON string. In a real app, this would be a structured UI component (checkboxes for Mon, Tue etc.)
    let scheduleJson = data.preferredSchedule;
    try {
      JSON.parse(data.preferredSchedule);
    } catch {
      // If it's not valid JSON, wrap it in a simple object for the backend jsonb column
      scheduleJson = JSON.stringify({ note: data.preferredSchedule });
    }

    updateMutation.mutate({
      preferredSchedule: scheduleJson,
      learningGoals: data.learningGoals,
      selfAssessedLevel: data.selfAssessedLevel,
    });
  };

  if (isLoading) {
    return <div className="p-8 text-center text-slate-500">Loading profile...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto p-6 mt-10 bg-white rounded-xl shadow-sm border border-slate-200">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">
          {profile?.isCompleted ? 'Edit Your Learning Profile' : 'Complete Your Learning Profile'}
        </h1>
        <p className="text-slate-600 mt-2">Help us understand your needs to find the best class for you.</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Preferred Schedule
          </label>
          <Input
            {...register('preferredSchedule')}
            placeholder='e.g., {"Mon": ["Morning"], "Wed": ["Evening"]} or plain text'
            disabled={updateMutation.isPending}
          />
          {errors.preferredSchedule && (
            <p className="text-red-500 text-sm mt-1">{errors.preferredSchedule.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Self-Assessed English Level
          </label>
          <select
            {...register('selfAssessedLevel')}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            disabled={updateMutation.isPending}
          >
            <option value="">Select a level...</option>
            <option value="A1">A1 (Beginner)</option>
            <option value="A2">A2 (Elementary)</option>
            <option value="B1">B1 (Intermediate)</option>
            <option value="B2">B2 (Upper Intermediate)</option>
            <option value="C1">C1 (Advanced)</option>
            <option value="C2">C2 (Proficient)</option>
          </select>
          {errors.selfAssessedLevel && (
            <p className="text-red-500 text-sm mt-1">{errors.selfAssessedLevel.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Learning Goals
          </label>
          <textarea
            {...register('learningGoals')}
            rows={4}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            placeholder="What do you hope to achieve in this program?"
            disabled={updateMutation.isPending}
          />
          {errors.learningGoals && (
            <p className="text-red-500 text-sm mt-1">{errors.learningGoals.message}</p>
          )}
        </div>

        <div className="flex justify-end pt-4">
          <Button 
            type="submit" 
            isLoading={updateMutation.isPending}
            disabled={updateMutation.isPending}
          >
            Save Profile & Continue
          </Button>
        </div>
      </form>
    </div>
  );
};
