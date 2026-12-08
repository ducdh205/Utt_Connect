export const ROLES = ['STUDENT', 'LECTURER', 'MODERATOR', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const POLICIES = ['EVERYONE', 'CLASSMATES', 'NOBODY'] as const;
export type Policy = (typeof POLICIES)[number];

export const USER_STATUSES = ['PENDING', 'ACTIVE'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SECTION_STATUSES = ['ACTIVE', 'CLOSING', 'ARCHIVED'] as const;
export type SectionStatus = (typeof SECTION_STATUSES)[number];

export const CONVERSATION_TYPES = ['DIRECT', 'GROUP', 'SECTION', 'ANNOUNCEMENT', 'ASSIGNMENT'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];
