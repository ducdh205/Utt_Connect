export type DocumentVisibility = 'SECTION' | 'COURSE';

export interface DocumentDto {
  id: string;
  title: string;
  mime: string;
  size: number;
  visibility: DocumentVisibility;
  sectionId: string | null;
  courseId: string;
  uploader: { id: string; name: string };
  createdAt: string;
  avgStars: number | null;
  ratingCount: number;
  myStars: number | null;
}

export interface CourseBriefDto {
  id: string;
  code: string;
  name: string;
}
