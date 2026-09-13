import { useQuery } from '@tanstack/react-query'
import {
  getDeviceOptions,
  getLearningLevels,
  getScheduleOptions,
  getSkillAreas,
} from '../api/lookupsApi'

const STALE_TIME = 10 * 60 * 1000 // Lookups rarely change within a session.

export const useSkillAreas = () =>
  useQuery({
    queryKey: ['lookups', 'skill-areas'],
    queryFn: getSkillAreas,
    staleTime: STALE_TIME,
  })

export const useLearningLevels = () =>
  useQuery({
    queryKey: ['lookups', 'learning-levels'],
    queryFn: getLearningLevels,
    staleTime: STALE_TIME,
  })

export const useDeviceOptions = () =>
  useQuery({
    queryKey: ['lookups', 'device-options'],
    queryFn: getDeviceOptions,
    staleTime: STALE_TIME,
  })

export const useScheduleOptions = () =>
  useQuery({
    queryKey: ['lookups', 'schedule-options'],
    queryFn: getScheduleOptions,
    staleTime: STALE_TIME,
  })
