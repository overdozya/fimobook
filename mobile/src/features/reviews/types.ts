export interface Review {
  authorName: string;
  authorLevel: number;
  cid: number;
  content: string;
  createdAt: string;
  dislikes: number;
  id: number;
  likes: number;
  rating: number;
  updatedAt: string;
  userId: number;
}

export interface ReviewInput {
  content: string;
  rating: number;
}

export interface RecentReview {
  authorName: string;
  authorLevel: number;
  cid: number;
  classCode: string;
  classImageUrl?: string | null;
  content: string;
  createdAt: string;
  dislikes: number;
  id: number;
  likes: number;
  ovr: number;
  playerName: string;
  position: string;
  rating: number;
  userId: number;
}
