import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Document } from './document.entity';

@Entity('quizzes')
export class Quiz {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @Index() @Column({ name: 'document_id', type: 'uuid' }) documentId: string;
  @ManyToOne(() => Document, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'document_id' })
  document: Document;
  @Column() title: string;
  @Column() difficulty: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @OneToMany(() => QuizQuestion, (q) => q.quiz) questions: QuizQuestion[];
}

@Entity('quiz_questions')
export class QuizQuestion {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'quiz_id', type: 'uuid' }) quizId: string;
  @ManyToOne(() => Quiz, (q) => q.questions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quiz_id' })
  quiz: Quiz;
  @Column() position: number;
  @Column({ type: 'text' }) question: string;
  @Column({ type: 'jsonb' }) options: string[];
  @Column({ name: 'correct_index' }) correctIndex: number;
  @Column({ type: 'text' }) explanation: string;
  @Column({ name: 'source_page', default: 0 }) sourcePage: number;
}

@Entity('quiz_attempts')
export class QuizAttempt {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ name: 'quiz_id', type: 'uuid' }) quizId: string;
  @ManyToOne(() => Quiz, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quiz_id' })
  quiz: Quiz;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @Column({ type: 'jsonb' }) answers: number[];
  @Column() score: number;
  @Column() total: number;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
