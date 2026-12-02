import type { CommunityCategory, CommunitySort } from './types';

import { colors } from '@/constants/theme';

export type CommunityForumId = 'all' | 'popular' | 'free' | 'question';

export interface CommunityForum {
  category: CommunityCategory;
  id: CommunityForumId;
  label: string;
  sort: CommunitySort;
  title: string;
}

export const COMMUNITY_FORUMS: CommunityForum[] = [
  { category: 'ALL', id: 'all', label: '전체', sort: 'latest', title: '전체게시판' },
  { category: 'ALL', id: 'popular', label: '인기', sort: 'popular', title: '인기게시판' },
  { category: 'FREE', id: 'free', label: '자유', sort: 'latest', title: '자유게시판' },
  { category: 'QUESTION', id: 'question', label: '질문', sort: 'latest', title: '질문게시판' },
];

export const COMMUNITY_CATEGORY_LABEL: Record<Exclude<CommunityCategory, 'ALL'>, string> = {
  FREE: '자유',
  QUESTION: '질문',
};

export const COMMUNITY_CATEGORY_COLOR: Record<Exclude<CommunityCategory, 'ALL'>, string> = {
  get FREE() { return colors.accentBlue; },
  get QUESTION() { return colors.categoryQuestion; },
};

export function getCommunityForum(id: string | undefined) {
  return COMMUNITY_FORUMS.find((forum) => forum.id === id) ?? COMMUNITY_FORUMS[0];
}
