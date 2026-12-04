import { and, eq } from 'drizzle-orm';
import { getDb } from './index';
import { runMigrations } from './migrate';
import { ensureGlobalCatalogs, seedInstitutionDefaults } from './bootstrap';
import { hashPassword } from '@/server/auth/password';
import { invalidateInstallationCache, invalidateInstitutionCache } from '@/server/auth/tenancy';
import { invalidateRbacCache } from '@/server/auth/rbac';
import { MODULE_PRESETS, provisionInstitutionModules } from '@/server/modules/registry';
import { cacheClearAll } from '@/server/cache';
import {
  academicCalendarEvents,
  academicTerms,
  academicYears,
  announcements,
  assignments,
  attendanceRecords,
  attendanceSessions,
  badges,
  classSchedules,
  cohorts,
  courseCategories,
  courseInstructors,
  courseSections,
  courses,
  discussions,
  discussionPosts,
  enrollments,
  gradeCategories,
  gradeItems,
  grades,
  installationConfig,
  institutions,
  issuedCertificates,
  learningEvents,
  lessonProgress,
  lessons,
  orgLevelDefinitions,
  orgUnits,
  programs,
  questionBanks,
  questions,
  quizQuestions,
  quizzes,
  roleAssignments,
  roles,
  userProfiles,
  users,
} from './schema';

export const DEMO_SEED_TAG = 'acedra-demo-v1';

export interface SeedDemoResult {
  skipped: boolean;
  reason?: string;
  mode: 'single' | 'multi';
  institutions: Array<{ id: string; name: string; slug: string }>;
}

export async function seedDemoDatabase(options?: {
  force?: boolean;
  mode?: 'single' | 'multi';
}): Promise<SeedDemoResult> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeding is strictly prohibited in production environments.');
  }
  const force = options?.force ?? false;
  const mode: 'single' | 'multi' = options?.mode ?? 'multi';

  await runMigrations();
  const db = getDb();
  await ensureGlobalCatalogs(db);

  const existing = await db.select({ id: institutions.id }).from(institutions).limit(1);
  if (existing.length > 0 && !force) {
    return {
      skipped: true,
      reason: 'Database already contains institutions. Pass --force or run db:reset-demo first.',
      mode,
      institutions: [],
    };
  }

  const demoPassHash = await hashPassword('AcedraDemo123!');

  // Demo Institution A: University Persona
  const [uni] = await db
    .insert(institutions)
    .values({
      name: 'Northbridge University',
      shortName: 'Northbridge',
      legalName: 'Northbridge University System',
      slug: force ? `northbridge-${Date.now().toString(36)}` : 'northbridge',
      institutionType: 'university',
      timezone: 'UTC',
      locale: 'en-US',
      currency: 'USD',
      dateFormat: 'MMM d, yyyy',
      officialEmail: 'registrar@northbridge.demo',
      isDemoData: true,
      demoSeedTag: DEMO_SEED_TAG,
    })
    .returning();

  const uniRoles = await seedInstitutionDefaults(db, uni!.id, uni!.name);
  await provisionInstitutionModules(uni!.id, MODULE_PRESETS.full.keys);

  const [campusLvl] = await db
    .insert(orgLevelDefinitions)
    .values({ institutionId: uni!.id, key: 'campus', singularLabel: 'Campus', pluralLabel: 'Campuses', depthOrder: 1, canHoldCourses: false })
    .returning();
  const [facultyLvl] = await db
    .insert(orgLevelDefinitions)
    .values({ institutionId: uni!.id, key: 'faculty', singularLabel: 'Faculty', pluralLabel: 'Faculties', depthOrder: 2, canHoldCourses: false })
    .returning();
  const [deptLvl] = await db
    .insert(orgLevelDefinitions)
    .values({ institutionId: uni!.id, key: 'department', singularLabel: 'Department', pluralLabel: 'Departments', depthOrder: 3, canHoldCourses: true })
    .returning();

  const [mainCampus] = await db
    .insert(orgUnits)
    .values({ institutionId: uni!.id, levelId: campusLvl!.id, code: 'MAIN', name: 'Main Campus', visibility: 'public' })
    .returning();
  const [engFaculty] = await db
    .insert(orgUnits)
    .values({ institutionId: uni!.id, levelId: facultyLvl!.id, parentId: mainCampus!.id, code: 'FOE', name: 'Faculty of Engineering', visibility: 'public' })
    .returning();
  const [csDept] = await db
    .insert(orgUnits)
    .values({ institutionId: uni!.id, levelId: deptLvl!.id, parentId: engFaculty!.id, code: 'CS', name: 'Computer Science', visibility: 'public' })
    .returning();

  const [uniAdmin] = await db
    .insert(users)
    .values({
      institutionId: uni!.id,
      email: 'admin@northbridge.demo',
      passwordHash: demoPassHash,
      displayName: 'Elena Vance',
      emailVerified: true,
      isPlatformUser: mode === 'multi',
    })
    .returning();
  await db.insert(userProfiles).values({ userId: uniAdmin!.id, institutionId: uni!.id, title: 'Provost & Platform Admin' });
  await db.insert(roleAssignments).values({
    userId: uniAdmin!.id,
    roleId: uniRoles.get('institution_owner')!,
    institutionId: uni!.id,
    scopeType: 'institution',
    scopeId: uni!.id,
  });

  if (mode === 'multi') {
    const [platSuper] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.key, 'platform_super_admin'), eq(roles.tier, 'platform')))
      .limit(1);
    if (platSuper) {
      await db.insert(roleAssignments).values({
        userId: uniAdmin!.id,
        roleId: platSuper.id,
        institutionId: null,
        scopeType: 'platform',
        scopeId: 'global',
      });
    }
  }

  const [uniInstructor] = await db
    .insert(users)
    .values({
      institutionId: uni!.id,
      email: 'instructor@northbridge.demo',
      passwordHash: demoPassHash,
      displayName: 'Dr. Marcus Chen',
      emailVerified: true,
    })
    .returning();
  await db.insert(userProfiles).values({ userId: uniInstructor!.id, institutionId: uni!.id, title: 'Associate Professor' });
  await db.insert(roleAssignments).values({
    userId: uniInstructor!.id,
    roleId: uniRoles.get('instructor')!,
    institutionId: uni!.id,
    scopeType: 'institution',
    scopeId: uni!.id,
  });

  const [uniStudent] = await db
    .insert(users)
    .values({
      institutionId: uni!.id,
      email: 'student@northbridge.demo',
      passwordHash: demoPassHash,
      displayName: 'Maya Patel',
      emailVerified: true,
    })
    .returning();
  await db.insert(userProfiles).values({ userId: uniStudent!.id, institutionId: uni!.id });
  await db.insert(roleAssignments).values({
    userId: uniStudent!.id,
    roleId: uniRoles.get('student')!,
    institutionId: uni!.id,
    scopeType: 'institution',
    scopeId: uni!.id,
  });

  const [ay] = await db
    .insert(academicYears)
    .values({
      institutionId: uni!.id,
      name: '2026–2027 Academic Year',
      code: 'AY26-27',
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2027-06-30T00:00:00Z'),
      isCurrent: true,
    })
    .returning();

  const [fallTerm] = await db
    .insert(academicTerms)
    .values({
      institutionId: uni!.id,
      academicYearId: ay!.id,
      termType: 'semester',
      name: 'Fall Semester 2026',
      code: 'FALL26',
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2026-12-20T00:00:00Z'),
      isCurrent: true,
    })
    .returning();

  const [bsCs] = await db
    .insert(programs)
    .values({
      institutionId: uni!.id,
      orgUnitId: csDept!.id,
      code: 'BS-CS',
      name: 'B.S. in Computer Science',
      durationLabel: '4 Years',
    })
    .returning();

  await db.insert(cohorts).values({
    institutionId: uni!.id,
    programId: bsCs!.id,
    termId: fallTerm!.id,
    code: 'CS-2026',
    name: 'Class of 2026',
  });

  await db.insert(academicCalendarEvents).values({
    institutionId: uni!.id,
    termId: fallTerm!.id,
    title: 'Midterm Assessment Week',
    eventType: 'exam',
    startsAt: new Date(Date.now() + 7 * 86400_000),
    endsAt: new Date(Date.now() + 12 * 86400_000),
  });

  const [cat] = await db
    .insert(courseCategories)
    .values({ institutionId: uni!.id, slug: 'systems', name: 'Systems & Architecture' })
    .returning();

  const [course] = await db
    .insert(courses)
    .values({
      institutionId: uni!.id,
      orgUnitId: csDept!.id,
      termId: fallTerm!.id,
      categoryId: cat!.id,
      code: 'CS-301',
      title: 'Distributed Systems & Fault Tolerance',
      shortDescription: 'Consensus algorithms, replication, distributed transactions, and observability.',
      fullDescription: 'Explore how resilient distributed systems are designed, modeled, and operated in production.',
      learningObjectives: ['Explain Raft consensus', 'Design idempotent RPC APIs', 'Analyze CAP trade-offs'],
      difficulty: 'advanced',
      deliveryMode: 'blended',
      enrollmentMethod: 'open',
      visibility: 'public',
      status: 'published',
      certificateEligible: true,
      createdBy: uniInstructor!.id,
    })
    .returning();

  await db.insert(courseInstructors).values({
    institutionId: uni!.id,
    courseId: course!.id,
    userId: uniInstructor!.id,
    instructorRole: 'instructor',
  });

  const [sec1] = await db
    .insert(courseSections)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      title: 'Module 1: Foundations of Distributed State',
      sortOrder: 1,
      isPublished: true,
    })
    .returning();

  const [lesson1] = await db
    .insert(lessons)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      sectionId: sec1!.id,
      title: 'Logical Clocks & Causal Ordering',
      lessonType: 'rich_text',
      sortOrder: 1,
      isPublished: true,
      durationMinutes: 25,
      contentJson: {
        markdown:
          '## Why Physical Clocks Drift\n\nIn distributed systems, nodes cannot rely on synchronized wall-clock time alone. Lamport timestamps establish a partial causal ordering across concurrent processes.',
      },
    })
    .returning();

  await db.insert(lessons).values({
    institutionId: uni!.id,
    courseId: course!.id,
    sectionId: sec1!.id,
    title: 'Raft Consensus Walkthrough',
    lessonType: 'external_link',
    sortOrder: 2,
    isPublished: true,
    durationMinutes: 18,
    contentJson: { url: 'https://raft.github.io/', summary: 'Interactive visualization of leader election and log replication.' },
  });

  await db.insert(enrollments).values({
    institutionId: uni!.id,
    courseId: course!.id,
    userId: uniStudent!.id,
    status: 'active',
    progressPercent: 50,
    lastLessonId: lesson1!.id,
  });

  await db.insert(lessonProgress).values({
    institutionId: uni!.id,
    courseId: course!.id,
    lessonId: lesson1!.id,
    userId: uniStudent!.id,
    status: 'completed',
    completedAt: new Date(),
  });

  await db.insert(learningEvents).values({
    institutionId: uni!.id,
    userId: uniStudent!.id,
    courseId: course!.id,
    eventType: 'lesson_completed',
    objectType: 'lesson',
    objectId: lesson1!.id,
  });

  const [assign] = await db
    .insert(assignments)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      title: 'Implement Idempotent Key-Value RPC',
      instructions: 'Submit a link or summary of your retry-safe state machine design.',
      dueAt: new Date(Date.now() + 5 * 86400_000),
      maxMarks: '100',
    })
    .returning();

  const [bank] = await db
    .insert(questionBanks)
    .values({ institutionId: uni!.id, courseId: course!.id, title: 'Distributed Systems Bank', createdBy: uniInstructor!.id })
    .returning();

  const [q1] = await db
    .insert(questions)
    .values({
      institutionId: uni!.id,
      bankId: bank!.id,
      questionType: 'mcq',
      prompt: 'Which property ensures all non-faulty nodes eventually agree on the same log entry?',
      marks: '5',
      configJson: { options: ['Safety & Liveness', 'Eventual Isolation', 'Stateless Routing', 'Zero-Copy'], correctIndex: 0 },
    })
    .returning();

  const [quiz] = await db
    .insert(quizzes)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      title: 'Module 1 Checkpoint Quiz',
      timeLimitMinutes: 20,
      maxAttempts: 2,
      availableUntil: new Date(Date.now() + 10 * 86400_000),
    })
    .returning();

  await db.insert(quizQuestions).values({ quizId: quiz!.id, questionId: q1!.id, sortOrder: 1 });

  const [gCat] = await db
    .insert(gradeCategories)
    .values({ institutionId: uni!.id, courseId: course!.id, name: 'Coursework', weightPercent: '100', sortOrder: 1 })
    .returning();

  const [gItem] = await db
    .insert(gradeItems)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      categoryId: gCat!.id,
      sourceType: 'assignment',
      sourceId: assign!.id,
      title: assign!.title,
      maxPoints: '100',
    })
    .returning();

  await db.insert(grades).values({
    institutionId: uni!.id,
    courseId: course!.id,
    gradeItemId: gItem!.id,
    userId: uniStudent!.id,
    score: '92',
    feedback: 'Strong fault-handling analysis.',
    gradedBy: uniInstructor!.id,
  });

  const [disc] = await db
    .insert(discussions)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      title: 'Split-brain scenarios in 3-node clusters',
      body: 'Share how quorum sizing prevents dual leaders during network partitions.',
      authorId: uniInstructor!.id,
      isPinned: true,
    })
    .returning();

  await db.insert(discussionPosts).values({
    institutionId: uni!.id,
    discussionId: disc!.id,
    authorId: uniStudent!.id,
    body: 'With 3 nodes, a strict majority of 2 guarantees at most one partition can elect a leader.',
  });

  await db.insert(announcements).values({
    institutionId: uni!.id,
    courseId: course!.id,
    title: 'Office Hours Schedule Updated',
    body: 'Weekly Q&A sessions will run Thursdays at 16:00 UTC.',
    authorId: uniInstructor!.id,
  });

  const [sched] = await db
    .insert(classSchedules)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      instructorId: uniInstructor!.id,
      title: 'CS-301 Live Seminar',
      deliveryType: 'online',
      locationOrUrl: 'https://meet.northbridge.demo/cs301',
      dayOfWeek: 2,
      startTime: '14:00',
      endTime: '15:30',
    })
    .returning();

  const [attSess] = await db
    .insert(attendanceSessions)
    .values({
      institutionId: uni!.id,
      courseId: course!.id,
      scheduleId: sched!.id,
      title: 'Week 1 Lecture',
      sessionDate: new Date(),
      createdBy: uniInstructor!.id,
    })
    .returning();

  await db.insert(attendanceRecords).values({
    institutionId: uni!.id,
    sessionId: attSess!.id,
    userId: uniStudent!.id,
    status: 'present',
    method: 'manual',
    markedBy: uniInstructor!.id,
  });

  await db.insert(badges).values({
    institutionId: uni!.id,
    name: 'Systems Architect',
    description: 'Completed Distributed Systems core modules with distinction.',
    criteriaText: '100% progress and >= 85% gradebook average.',
  });

  await db.insert(issuedCertificates).values({
    institutionId: uni!.id,
    courseId: course!.id,
    userId: uniStudent!.id,
    verificationCode: force ? `ACD-NB-${Date.now().toString(36).toUpperCase()}` : 'ACD-NB-CS301-2026',
    recipientName: uniStudent!.displayName,
    courseTitle: course!.title,
    status: 'active',
  });

  const seededInstitutions: Array<{ id: string; name: string; slug: string }> = [
    { id: uni!.id, name: uni!.name, slug: uni!.slug },
  ];

  // Demo Institution B (only in multi-institution mode)
  if (mode === 'multi') {
    const [corp] = await db
      .insert(institutions)
      .values({
        name: 'Meridian Enterprise Academy',
        shortName: 'Meridian',
        legalName: 'Meridian Enterprise Training Inc.',
        slug: force ? `meridian-${Date.now().toString(36)}` : 'meridian',
        institutionType: 'company',
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
        dateFormat: 'MMM d, yyyy',
        officialEmail: 'learning@meridian.demo',
        isDemoData: true,
        demoSeedTag: DEMO_SEED_TAG,
      })
      .returning();

    const corpRoles = await seedInstitutionDefaults(db, corp!.id, corp!.name);
    await provisionInstitutionModules(corp!.id, MODULE_PRESETS.corporate.keys);

    await db.insert(orgLevelDefinitions).values({
      institutionId: corp!.id,
      key: 'division',
      singularLabel: 'Division',
      pluralLabel: 'Divisions',
      depthOrder: 1,
      canHoldCourses: true,
    });

    const [corpAdmin] = await db
      .insert(users)
      .values({
        institutionId: corp!.id,
        email: 'admin@meridian.demo',
        passwordHash: demoPassHash,
        displayName: 'Jordan Blake',
        emailVerified: true,
      })
      .returning();
    await db.insert(userProfiles).values({ userId: corpAdmin!.id, institutionId: corp!.id, title: 'VP Learning & Enablement' });
    await db.insert(roleAssignments).values({
      userId: corpAdmin!.id,
      roleId: corpRoles.get('institution_owner')!,
      institutionId: corp!.id,
      scopeType: 'institution',
      scopeId: corp!.id,
    });

    seededInstitutions.push({ id: corp!.id, name: corp!.name, slug: corp!.slug });
  }

  // Persist installation_config marking this installation as demo-seeded
  await db
    .insert(installationConfig)
    .values({
      id: 'singleton',
      deploymentMode: mode,
      initializedAt: new Date(),
      primaryInstitutionId: uni!.id,
      isDemoSeeded: true,
      demoSeedTag: DEMO_SEED_TAG,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: installationConfig.id,
      set: {
        deploymentMode: mode,
        initializedAt: new Date(),
        primaryInstitutionId: uni!.id,
        isDemoSeeded: true,
        demoSeedTag: DEMO_SEED_TAG,
        updatedAt: new Date(),
      },
    });

  invalidateInstallationCache();
  invalidateInstitutionCache();
  invalidateRbacCache();
  cacheClearAll();

  return {
    skipped: false,
    mode,
    institutions: seededInstitutions,
  };
}
