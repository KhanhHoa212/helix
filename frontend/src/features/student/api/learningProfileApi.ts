import axiosInstance from '@/shared/api/axiosInstance';
import { API_ENDPOINTS } from '@/shared/constants';
import axios from 'axios';
import { LearningProfile, UpdateProfileRequest } from '../types/learningProfile';

export const getLearningProfile = async (): Promise<LearningProfile | null> => {
  try {
    const response = await axiosInstance.get<LearningProfile>(API_ENDPOINTS.STUDENT_PROFILE_ME);
    return response.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null; // Profile not found (not completed yet)
    }
    throw error;
  }
};

export const updateLearningProfile = async (data: UpdateProfileRequest): Promise<{ profileId: number, isCompleted: boolean }> => {
  const response = await axiosInstance.put<{ profileId: number, isCompleted: boolean }>(API_ENDPOINTS.STUDENT_PROFILE_ME, data);
  return response.data;
};
