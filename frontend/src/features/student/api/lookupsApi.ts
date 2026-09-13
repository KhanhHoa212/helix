import axiosInstance from '@/shared/api/axiosInstance'
import { API_ENDPOINTS } from '@/shared/constants'
import type {
  LookupOption,
  LearningLevelOption,
  ScheduleOption,
} from '../types/lookups'
import type { SkillArea } from '../types/lookups'

export const getSkillAreas = async (): Promise<SkillArea[]> => {
  const response = await axiosInstance.get<SkillArea[]>(API_ENDPOINTS.SKILL_AREAS)
  return response.data
}

export const getLearningLevels = async (): Promise<LearningLevelOption[]> => {
  const response = await axiosInstance.get<LearningLevelOption[]>(
    API_ENDPOINTS.LOOKUPS.LEARNING_LEVELS,
  )
  return response.data
}

export const getDeviceOptions = async (): Promise<LookupOption[]> => {
  const response = await axiosInstance.get<LookupOption[]>(
    API_ENDPOINTS.LOOKUPS.DEVICE_OPTIONS,
  )
  return response.data
}

export const getScheduleOptions = async (): Promise<ScheduleOption[]> => {
  const response = await axiosInstance.get<ScheduleOption[]>(
    API_ENDPOINTS.LOOKUPS.SCHEDULE_OPTIONS,
  )
  return response.data
}
