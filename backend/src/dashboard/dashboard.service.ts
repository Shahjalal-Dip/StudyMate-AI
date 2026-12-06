import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Conversation, Document, Quiz, QuizAttempt } from '../entities';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Document) private docs: Repository<Document>,
    @InjectRepository(Conversation) private convs: Repository<Conversation>,
    @InjectRepository(Quiz) private quizzes: Repository<Quiz>,
    @InjectRepository(QuizAttempt) private attempts: Repository<QuizAttempt>,
  ) {}

  async get(userId: string) {
    const [documentCount, conversationCount, quizCount, recentDocs, recentConvs, recentQuizzes, allAttempts] = await Promise.all([
      this.docs.count({ where: { userId } }),
      this.convs.count({ where: { userId } }),
      this.quizzes.count({ where: { userId } }),
      this.docs.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 5 }),
      this.convs.find({ where: { userId }, order: { updatedAt: 'DESC' }, take: 5, relations: { document: true } }),
      this.quizzes.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 5, relations: { document: true } }),
      this.attempts.find({ where: { userId }, select: ['quizId', 'score', 'total'] }),
    ]);
    const avg = allAttempts.length
      ? Math.round(allAttempts.reduce((s, a) => s + (a.score / a.total) * 100, 0) / allAttempts.length)
      : null;
    const quizAttempts = recentQuizzes.length
      ? await this.attempts.find({ where: { userId, quizId: In(recentQuizzes.map((q) => q.id)) } })
      : [];

    return {
      stats: { documents: documentCount, conversations: conversationCount, quizzes: quizCount, quizAttempts: allAttempts.length, averageScore: avg },
      recentDocuments: recentDocs.map((d) => ({ id: d.id, fileName: d.fileName, status: d.status, pageCount: d.pageCount, createdAt: d.createdAt })),
      recentConversations: recentConvs.map((c) => ({ id: c.id, title: c.title, documentId: c.documentId, documentName: c.document?.fileName, updatedAt: c.updatedAt })),
      recentQuizzes: recentQuizzes.map((q) => {
        const mine = quizAttempts.filter((a) => a.quizId === q.id);
        return {
          id: q.id, title: q.title, difficulty: q.difficulty, documentId: q.documentId, createdAt: q.createdAt,
          bestPercentage: mine.length ? Math.max(...mine.map((a) => Math.round((a.score / a.total) * 100))) : null,
        };
      }),
    };
  }
}
