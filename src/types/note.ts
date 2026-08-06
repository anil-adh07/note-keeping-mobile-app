export type Note = {
  id: string;
  title: string;
  contentHtml: string;
  updatedAt: number;
  isLocked?: boolean;
  passwordHash?: string | null;
};
