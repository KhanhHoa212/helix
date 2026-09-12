import axiosInstance from '@/shared/api/axiosInstance';
import { LearningProfile, UpdateProfileRequest } from '../types/profile';

export const getMyProfile = async (): Promise<LearningProfile | null> => {
  try {
    const response = await axiosInstance.get<LearningProfile>('/studentprofiles/me');
    return response.data;
  } catch (error: any) {
    if (error.response?.status === 404) {
      return null; // Profile not found (not completed yet)
    }
    throw error;
  }
};

export const updateMyProfile = async (data: UpdateProfileRequest): Promise<{ profileId: number, isCompleted: boolean }> => {
  const response = await axiosInstance.put<{ profileId: number, isCompleted: boolean }>('/studentprofiles/me', data);
  return response.data;
};
