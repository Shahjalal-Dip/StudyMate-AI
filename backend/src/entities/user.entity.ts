import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) email: string;
  @Column({ default: '' }) name: string;
  @Column({ name: 'password_hash', select: false }) passwordHash: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
