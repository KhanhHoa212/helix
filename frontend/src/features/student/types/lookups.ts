export interface SkillArea {
  id: number
  name: string
}

export interface LookupOption {
  value: string
  label: string
}

export interface LearningLevelOption extends LookupOption {
  description: string
  courseLevel: string
}

export interface ScheduleOption extends LookupOption {
  days: string[]
  timeSlot: string
}
