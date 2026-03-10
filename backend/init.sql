-- ============================================================
-- Pre-loaded Database for SQL Lab Practice
-- Dr. Husam Alkinani - Database Theory I
-- University Database - Comprehensive Schema
-- ============================================================

-- ============================================================
-- 1. DEPARTMENTS
-- ============================================================
CREATE TABLE departments (
    dept_id INTEGER PRIMARY KEY,
    dept_name TEXT NOT NULL UNIQUE,
    head_of_dept TEXT,
    budget REAL,
    established_date TEXT,
    building TEXT
);

INSERT INTO departments VALUES (1, 'Computer Science', 'Dr. Husam Alkinani', 850000.00, '1995-09-01', 'Technology Building');
INSERT INTO departments VALUES (2, 'Mathematics', 'Dr. Nadia Al-Rashid', 620000.00, '1990-03-15', 'Science Building');
INSERT INTO departments VALUES (3, 'Engineering', 'Dr. Tariq Al-Mansour', 1100000.00, '1988-01-10', 'Engineering Complex');
INSERT INTO departments VALUES (4, 'Physics', 'Dr. Amira Saleh', 720000.00, '1992-06-20', 'Science Building');
INSERT INTO departments VALUES (5, 'Information Systems', 'Dr. Khaled Al-Otaibi', 580000.00, '2005-09-01', 'Technology Building');
INSERT INTO departments VALUES (6, 'Statistics', NULL, 400000.00, '2010-01-15', 'Science Building');

-- ============================================================
-- 2. PROFESSORS
-- ============================================================
CREATE TABLE professors (
    professor_id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    dept_id INTEGER,
    email TEXT UNIQUE,
    hire_date TEXT,
    salary REAL,
    specialization TEXT,
    FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
);

INSERT INTO professors VALUES (1, 'Husam', 'Alkinani', 1, 'husam@university.edu', '2010-09-01', 95000.00, 'Database Systems');
INSERT INTO professors VALUES (2, 'Ahmed', 'Al-Zahrani', 1, 'ahmed.z@university.edu', '2012-01-15', 88000.00, 'Artificial Intelligence');
INSERT INTO professors VALUES (3, 'Nadia', 'Al-Rashid', 2, 'nadia@university.edu', '2008-03-10', 92000.00, 'Applied Mathematics');
INSERT INTO professors VALUES (4, 'Tariq', 'Al-Mansour', 3, 'tariq@university.edu', '2005-09-01', 105000.00, 'Software Engineering');
INSERT INTO professors VALUES (5, 'Amira', 'Saleh', 4, 'amira@university.edu', '2015-02-20', 82000.00, 'Quantum Physics');
INSERT INTO professors VALUES (6, 'Khaled', 'Al-Otaibi', 5, 'khaled@university.edu', '2011-08-15', 90000.00, 'Information Security');
INSERT INTO professors VALUES (7, 'Sara', 'Al-Harbi', 2, 'sara.h@university.edu', '2018-09-01', 78000.00, 'Statistics');
INSERT INTO professors VALUES (8, 'Faisal', 'Al-Dosari', 1, 'faisal@university.edu', '2020-01-10', 75000.00, 'Machine Learning');

-- ============================================================
-- 3. STUDENTS
-- ============================================================
CREATE TABLE students (
    student_id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT,
    birth_date TEXT,
    gender TEXT CHECK(gender IN ('M', 'F')),
    gpa REAL,
    dept_id INTEGER,
    enrollment_date TEXT DEFAULT (date('now')),
    address TEXT,
    FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
);

INSERT INTO students VALUES (1, 'Ali', 'Mohammed', 'ali@university.edu', '0501234567', '2002-03-15', 'M', 3.75, 1, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (2, 'Sara', 'Ahmed', 'sara@university.edu', '0509876543', '2003-07-22', 'F', 3.90, 1, '2024-09-01', 'Jeddah');
INSERT INTO students VALUES (3, 'Omar', 'Hassan', 'omar@university.edu', '0551112233', '2002-11-08', 'M', 3.20, 1, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (4, 'Fatima', 'Ali', 'fatima@university.edu', '0562223344', '2003-01-30', 'F', 3.95, 2, '2024-09-15', 'Dammam');
INSERT INTO students VALUES (5, 'Yusuf', 'Ibrahim', 'yusuf@university.edu', '0573334455', '2001-09-12', 'M', 2.80, 3, '2024-09-15', 'Mecca');
INSERT INTO students VALUES (6, 'Layla', 'Khalid', 'layla@university.edu', '0584445566', '2003-05-18', 'F', 3.60, 1, '2024-10-01', 'Medina');
INSERT INTO students VALUES (7, 'Mohammed', 'Al-Farsi', 'mfarsi@university.edu', '0595556677', '2002-08-25', 'M', 3.45, 2, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (8, 'Noura', 'Al-Qahtani', 'noura@university.edu', '0506667788', '2003-12-03', 'F', 3.85, 3, '2024-09-01', 'Jeddah');
INSERT INTO students VALUES (9, 'Khalid', 'Al-Shehri', 'khalid.s@university.edu', '0517778899', '2001-04-17', 'M', 2.50, 4, '2024-09-15', 'Tabuk');
INSERT INTO students VALUES (10, 'Amal', 'Al-Dosari', 'amal@university.edu', '0528889900', '2002-10-09', 'F', 3.70, 5, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (11, 'Hassan', 'Al-Malki', 'hassan.m@university.edu', '0539990011', '2003-02-28', 'M', 3.10, 1, '2024-10-01', 'Jeddah');
INSERT INTO students VALUES (12, 'Reem', 'Al-Ghamdi', 'reem@university.edu', '0540001122', '2002-06-14', 'F', 3.55, 2, '2024-09-01', 'Dammam');
INSERT INTO students VALUES (13, 'Abdullah', 'Al-Harbi', 'abdullah@university.edu', '0551112234', '2001-12-21', 'M', 2.95, 3, '2024-09-15', 'Riyadh');
INSERT INTO students VALUES (14, 'Maha', 'Al-Subaie', 'maha@university.edu', '0562223345', '2003-08-07', 'F', 3.80, 1, '2024-09-01', 'Mecca');
INSERT INTO students VALUES (15, 'Faisal', 'Al-Tamimi', 'faisal.t@university.edu', '0573334456', '2002-01-19', 'M', 3.30, 4, '2024-10-01', 'Medina');
INSERT INTO students VALUES (16, 'Huda', 'Al-Mutairi', 'huda@university.edu', '0584445567', '2003-04-11', 'F', 3.65, 5, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (17, 'Sami', 'Al-Ahmadi', 'sami@university.edu', '0595556678', '2001-07-26', 'M', 2.70, 1, '2024-09-15', 'Jeddah');
INSERT INTO students VALUES (18, 'Lina', 'Al-Zahrani', 'lina@university.edu', '0506667789', '2002-09-30', 'F', 3.40, 2, '2024-09-01', 'Dammam');
INSERT INTO students VALUES (19, 'Turki', 'Al-Otaibi', 'turki@university.edu', '0517778890', '2003-11-15', 'M', NULL, 1, '2025-01-15', 'Riyadh');
INSERT INTO students VALUES (20, 'Noor', 'Al-Salem', 'noor@university.edu', '0528889901', '2002-05-05', 'F', NULL, 3, '2025-01-15', 'Tabuk');
INSERT INTO students VALUES (21, 'Raed', 'Al-Juhani', 'raed@university.edu', '0539990012', '2001-03-08', 'M', 3.15, 6, '2024-09-01', 'Riyadh');
INSERT INTO students VALUES (22, 'Dana', 'Al-Shamrani', 'dana@university.edu', NULL, '2003-10-22', 'F', 3.50, 6, '2024-09-15', NULL);

-- ============================================================
-- 4. COURSES
-- ============================================================
CREATE TABLE courses (
    course_id INTEGER PRIMARY KEY,
    course_name TEXT NOT NULL,
    dept_id INTEGER,
    professor_id INTEGER,
    credits INTEGER DEFAULT 3,
    semester TEXT,
    description TEXT,
    FOREIGN KEY (dept_id) REFERENCES departments(dept_id),
    FOREIGN KEY (professor_id) REFERENCES professors(professor_id)
);

INSERT INTO courses VALUES (101, 'Database Theory I', 1, 1, 3, 'Fall 2024', 'Introduction to relational databases, SQL, and normalization');
INSERT INTO courses VALUES (102, 'Programming Fundamentals', 1, 2, 4, 'Fall 2024', 'Core programming concepts using Python');
INSERT INTO courses VALUES (103, 'Calculus I', 2, 3, 3, 'Fall 2024', 'Limits, derivatives, and integrals');
INSERT INTO courses VALUES (104, 'Data Structures', 1, 1, 3, 'Fall 2024', 'Arrays, linked lists, trees, and graphs');
INSERT INTO courses VALUES (105, 'Software Engineering', 3, 4, 3, 'Fall 2024', 'Software development lifecycle and methodologies');
INSERT INTO courses VALUES (106, 'Linear Algebra', 2, 3, 3, 'Fall 2024', 'Matrices, vectors, and linear transformations');
INSERT INTO courses VALUES (107, 'Physics I', 4, 5, 4, 'Fall 2024', 'Mechanics, thermodynamics, and waves');
INSERT INTO courses VALUES (108, 'Information Security', 5, 6, 3, 'Fall 2024', 'Fundamentals of cybersecurity and cryptography');
INSERT INTO courses VALUES (109, 'Artificial Intelligence', 1, 2, 3, 'Fall 2024', 'Search algorithms, knowledge representation, ML basics');
INSERT INTO courses VALUES (110, 'Statistics I', 2, 7, 3, 'Fall 2024', 'Descriptive and inferential statistics');
INSERT INTO courses VALUES (111, 'Machine Learning', 1, 8, 3, 'Spring 2025', 'Supervised and unsupervised learning algorithms');
INSERT INTO courses VALUES (112, 'Calculus II', 2, 3, 3, 'Spring 2025', 'Advanced integration techniques and series');
INSERT INTO courses VALUES (113, 'Database Theory II', 1, 1, 3, 'Spring 2025', 'Advanced SQL, transactions, and database administration');
INSERT INTO courses VALUES (114, 'Operating Systems', 1, NULL, 3, 'Spring 2025', 'Process management, memory, and file systems');

-- ============================================================
-- 5. PREREQUISITES
-- ============================================================
CREATE TABLE prerequisites (
    prereq_id INTEGER PRIMARY KEY,
    course_id INTEGER NOT NULL,
    prereq_course_id INTEGER NOT NULL,
    FOREIGN KEY (course_id) REFERENCES courses(course_id),
    FOREIGN KEY (prereq_course_id) REFERENCES courses(course_id)
);

INSERT INTO prerequisites VALUES (1, 104, 102);
INSERT INTO prerequisites VALUES (2, 109, 104);
INSERT INTO prerequisites VALUES (3, 111, 109);
INSERT INTO prerequisites VALUES (4, 112, 103);
INSERT INTO prerequisites VALUES (5, 113, 101);
INSERT INTO prerequisites VALUES (6, 105, 102);
INSERT INTO prerequisites VALUES (7, 111, 110);

-- ============================================================
-- 6. ENROLLMENTS
-- ============================================================
CREATE TABLE enrollments (
    enrollment_id INTEGER PRIMARY KEY,
    student_id INTEGER,
    course_id INTEGER,
    semester TEXT,
    enrollment_date TEXT,
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'dropped', 'completed')),
    FOREIGN KEY (student_id) REFERENCES students(student_id),
    FOREIGN KEY (course_id) REFERENCES courses(course_id)
);

INSERT INTO enrollments VALUES (1, 1, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (2, 1, 102, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (3, 2, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (4, 2, 103, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (5, 3, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (6, 3, 104, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (7, 4, 102, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (8, 4, 101, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (9, 5, 103, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (10, 5, 104, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (11, 6, 101, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (12, 6, 102, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (13, 7, 103, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (14, 7, 106, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (15, 8, 105, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (16, 8, 107, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (17, 9, 107, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (18, 9, 103, 'Fall 2024', '2024-09-15', 'dropped');
INSERT INTO enrollments VALUES (19, 10, 108, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (20, 10, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (21, 11, 101, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (22, 11, 104, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (23, 12, 106, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (24, 12, 110, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (25, 13, 105, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (26, 13, 107, 'Fall 2024', '2024-09-15', 'dropped');
INSERT INTO enrollments VALUES (27, 14, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (28, 14, 109, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (29, 15, 107, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (30, 15, 110, 'Fall 2024', '2024-10-01', 'completed');
INSERT INTO enrollments VALUES (31, 16, 108, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (32, 16, 101, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (33, 17, 101, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (34, 17, 102, 'Fall 2024', '2024-09-15', 'active');
INSERT INTO enrollments VALUES (35, 18, 103, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (36, 18, 110, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (37, 21, 110, 'Fall 2024', '2024-09-01', 'completed');
INSERT INTO enrollments VALUES (38, 22, 110, 'Fall 2024', '2024-09-15', 'completed');
INSERT INTO enrollments VALUES (39, 1, 104, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (40, 1, 111, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (41, 2, 112, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (42, 2, 113, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (43, 4, 113, 'Spring 2025', '2025-01-20', 'active');
INSERT INTO enrollments VALUES (44, 6, 104, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (45, 19, 101, 'Spring 2025', '2025-01-15', 'active');
INSERT INTO enrollments VALUES (46, 20, 105, 'Spring 2025', '2025-01-15', 'active');

-- ============================================================
-- 7. GRADES
-- ============================================================
CREATE TABLE grades (
    grade_id INTEGER PRIMARY KEY,
    enrollment_id INTEGER NOT NULL,
    midterm_score REAL,
    final_score REAL,
    assignment_score REAL,
    total_score REAL,
    letter_grade TEXT,
    FOREIGN KEY (enrollment_id) REFERENCES enrollments(enrollment_id)
);

INSERT INTO grades VALUES (1, 1, 42.0, 43.0, 28.0, 85.0, 'B+');
INSERT INTO grades VALUES (2, 2, 45.0, 45.0, 30.0, 90.0, 'A');
INSERT INTO grades VALUES (3, 3, 38.0, 40.0, 25.0, 78.0, 'C+');
INSERT INTO grades VALUES (4, 4, 47.0, 45.0, 30.0, 92.0, 'A');
INSERT INTO grades VALUES (5, 5, 44.0, 44.0, 28.0, 88.0, 'B+');
INSERT INTO grades VALUES (6, 6, 35.0, 40.0, 25.0, 75.0, 'C');
INSERT INTO grades VALUES (7, 7, 48.0, 47.0, 30.0, 95.0, 'A+');
INSERT INTO grades VALUES (8, 8, 40.0, 42.0, 27.0, 82.0, 'B');
INSERT INTO grades VALUES (9, 9, 32.0, 38.0, 22.0, 70.0, 'C');
INSERT INTO grades VALUES (10, 10, 43.0, 45.0, 28.0, 88.0, 'B+');
INSERT INTO grades VALUES (11, 11, 46.0, 45.0, 29.0, 91.0, 'A');
INSERT INTO grades VALUES (12, 12, 40.0, 44.0, 28.0, 84.0, 'B');
INSERT INTO grades VALUES (13, 13, 44.0, 43.0, 27.0, 86.0, 'B+');
INSERT INTO grades VALUES (14, 14, 39.0, 41.0, 26.0, 80.0, 'B');
INSERT INTO grades VALUES (15, 15, 46.0, 44.0, 29.0, 89.0, 'B+');
INSERT INTO grades VALUES (16, 16, 37.0, 39.0, 24.0, 76.0, 'C+');
INSERT INTO grades VALUES (17, 17, 30.0, 35.0, 20.0, 65.0, 'D');
INSERT INTO grades VALUES (18, 19, 43.0, 42.0, 28.0, 87.0, 'B+');
INSERT INTO grades VALUES (19, 20, 38.0, 41.0, 26.0, 79.0, 'C+');
INSERT INTO grades VALUES (20, 21, 35.0, 38.0, 24.0, 72.0, 'C');
INSERT INTO grades VALUES (21, 22, 40.0, 41.0, 25.0, 78.0, 'C+');
INSERT INTO grades VALUES (22, 23, 42.0, 43.0, 27.0, 85.0, 'B+');
INSERT INTO grades VALUES (23, 24, 44.0, 46.0, 29.0, 93.0, 'A');
INSERT INTO grades VALUES (24, 25, 33.0, 37.0, 22.0, 68.0, 'D+');
INSERT INTO grades VALUES (25, 27, 45.0, 44.0, 29.0, 90.0, 'A');
INSERT INTO grades VALUES (26, 28, 41.0, 43.0, 28.0, 86.0, 'B+');
INSERT INTO grades VALUES (27, 29, 36.0, 39.0, 24.0, 73.0, 'C');
INSERT INTO grades VALUES (28, 30, 43.0, 42.0, 27.0, 84.0, 'B');
INSERT INTO grades VALUES (29, 31, 47.0, 46.0, 30.0, 93.0, 'A');
INSERT INTO grades VALUES (30, 32, 39.0, 41.0, 26.0, 80.0, 'B');
INSERT INTO grades VALUES (31, 33, 28.0, 32.0, 18.0, 60.0, 'D');
INSERT INTO grades VALUES (32, 35, 41.0, 43.0, 27.0, 83.0, 'B');
INSERT INTO grades VALUES (33, 36, 38.0, 40.0, 25.0, 78.0, 'C+');
INSERT INTO grades VALUES (34, 37, 44.0, 45.0, 29.0, 91.0, 'A');
INSERT INTO grades VALUES (35, 38, NULL, NULL, 25.0, NULL, NULL);

-- ============================================================
-- 8. CLASSROOMS
-- ============================================================
CREATE TABLE classrooms (
    room_id INTEGER PRIMARY KEY,
    building TEXT NOT NULL,
    room_number TEXT NOT NULL,
    capacity INTEGER,
    has_projector INTEGER DEFAULT 1,
    has_computers INTEGER DEFAULT 0
);

INSERT INTO classrooms VALUES (1, 'Technology Building', 'T-101', 40, 1, 1);
INSERT INTO classrooms VALUES (2, 'Technology Building', 'T-202', 30, 1, 1);
INSERT INTO classrooms VALUES (3, 'Science Building', 'S-101', 50, 1, 0);
INSERT INTO classrooms VALUES (4, 'Science Building', 'S-305', 35, 1, 0);
INSERT INTO classrooms VALUES (5, 'Engineering Complex', 'E-110', 45, 1, 1);
INSERT INTO classrooms VALUES (6, 'Engineering Complex', 'E-220', 60, 1, 0);
INSERT INTO classrooms VALUES (7, 'Technology Building', 'T-LAB1', 25, 1, 1);
INSERT INTO classrooms VALUES (8, 'Science Building', 'S-LAB2', 20, 0, 1);

-- ============================================================
-- 9. SCHEDULE
-- ============================================================
CREATE TABLE schedule (
    schedule_id INTEGER PRIMARY KEY,
    course_id INTEGER NOT NULL,
    room_id INTEGER,
    day_of_week TEXT CHECK(day_of_week IN ('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday')),
    start_time TEXT,
    end_time TEXT,
    FOREIGN KEY (course_id) REFERENCES courses(course_id),
    FOREIGN KEY (room_id) REFERENCES classrooms(room_id)
);

INSERT INTO schedule VALUES (1, 101, 1, 'Sunday', '08:00', '09:30');
INSERT INTO schedule VALUES (2, 101, 1, 'Tuesday', '08:00', '09:30');
INSERT INTO schedule VALUES (3, 102, 7, 'Sunday', '10:00', '11:30');
INSERT INTO schedule VALUES (4, 102, 7, 'Wednesday', '10:00', '11:30');
INSERT INTO schedule VALUES (5, 103, 3, 'Monday', '08:00', '09:30');
INSERT INTO schedule VALUES (6, 103, 3, 'Wednesday', '08:00', '09:30');
INSERT INTO schedule VALUES (7, 104, 2, 'Monday', '10:00', '11:30');
INSERT INTO schedule VALUES (8, 104, 2, 'Thursday', '10:00', '11:30');
INSERT INTO schedule VALUES (9, 105, 5, 'Sunday', '12:00', '13:30');
INSERT INTO schedule VALUES (10, 105, 5, 'Tuesday', '12:00', '13:30');
INSERT INTO schedule VALUES (11, 106, 4, 'Monday', '12:00', '13:30');
INSERT INTO schedule VALUES (12, 106, 4, 'Wednesday', '12:00', '13:30');
INSERT INTO schedule VALUES (13, 107, 6, 'Sunday', '14:00', '15:30');
INSERT INTO schedule VALUES (14, 107, 6, 'Tuesday', '14:00', '15:30');
INSERT INTO schedule VALUES (15, 108, 2, 'Sunday', '14:00', '15:30');
INSERT INTO schedule VALUES (16, 108, 2, 'Wednesday', '14:00', '15:30');
INSERT INTO schedule VALUES (17, 109, 1, 'Monday', '14:00', '15:30');
INSERT INTO schedule VALUES (18, 109, 1, 'Thursday', '14:00', '15:30');
INSERT INTO schedule VALUES (19, 110, 3, 'Tuesday', '10:00', '11:30');
INSERT INTO schedule VALUES (20, 110, 3, 'Thursday', '10:00', '11:30');

-- ============================================================
-- 10. PROJECTS
-- ============================================================
CREATE TABLE projects (
    project_id INTEGER PRIMARY KEY,
    project_name TEXT NOT NULL,
    course_id INTEGER,
    student_id INTEGER,
    start_date TEXT,
    deadline TEXT,
    status TEXT DEFAULT 'in_progress' CHECK(status IN ('not_started', 'in_progress', 'submitted', 'graded')),
    score REAL,
    FOREIGN KEY (course_id) REFERENCES courses(course_id),
    FOREIGN KEY (student_id) REFERENCES students(student_id)
);

INSERT INTO projects VALUES (1, 'Library Database Design', 101, 1, '2024-10-01', '2024-12-01', 'graded', 92.0);
INSERT INTO projects VALUES (2, 'Library Database Design', 101, 2, '2024-10-01', '2024-12-01', 'graded', 88.0);
INSERT INTO projects VALUES (3, 'Library Database Design', 101, 3, '2024-10-01', '2024-12-01', 'graded', 75.0);
INSERT INTO projects VALUES (4, 'Snake Game', 102, 1, '2024-10-15', '2024-12-15', 'graded', 95.0);
INSERT INTO projects VALUES (5, 'Snake Game', 102, 6, '2024-10-15', '2024-12-15', 'graded', 87.0);
INSERT INTO projects VALUES (6, 'Bridge Simulation', 105, 8, '2024-10-20', '2024-12-20', 'graded', 80.0);
INSERT INTO projects VALUES (7, 'E-Commerce DB', 113, 2, '2025-02-01', '2025-04-15', 'in_progress', NULL);
INSERT INTO projects VALUES (8, 'E-Commerce DB', 113, 4, '2025-02-01', '2025-04-15', 'not_started', NULL);
INSERT INTO projects VALUES (9, 'ML Image Classifier', 111, 1, '2025-02-01', '2025-04-20', 'in_progress', NULL);
INSERT INTO projects VALUES (10, 'Library Database Design', 101, 5, '2024-10-01', '2024-12-01', 'submitted', NULL);

-- ============================================================
-- 11. LIBRARY_BOOKS
-- ============================================================
CREATE TABLE library_books (
    book_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    isbn TEXT UNIQUE,
    category TEXT,
    publication_year INTEGER,
    copies_available INTEGER DEFAULT 1
);

INSERT INTO library_books VALUES (1, 'Database System Concepts', 'Abraham Silberschatz', '978-0078022159', 'Computer Science', 2019, 3);
INSERT INTO library_books VALUES (2, 'Introduction to Algorithms', 'Thomas Cormen', '978-0262033848', 'Computer Science', 2009, 2);
INSERT INTO library_books VALUES (3, 'Calculus: Early Transcendentals', 'James Stewart', '978-1285741550', 'Mathematics', 2015, 4);
INSERT INTO library_books VALUES (4, 'Clean Code', 'Robert C. Martin', '978-0132350884', 'Computer Science', 2008, 1);
INSERT INTO library_books VALUES (5, 'Linear Algebra Done Right', 'Sheldon Axler', '978-3319110790', 'Mathematics', 2014, 2);
INSERT INTO library_books VALUES (6, 'Fundamentals of Physics', 'David Halliday', '978-1118230718', 'Physics', 2013, 3);
INSERT INTO library_books VALUES (7, 'The Art of SQL', 'Stephane Faroult', '978-0596008949', 'Computer Science', 2006, 1);
INSERT INTO library_books VALUES (8, 'Artificial Intelligence: A Modern Approach', 'Stuart Russell', '978-0134610993', 'Computer Science', 2020, 2);
INSERT INTO library_books VALUES (9, 'Probability and Statistics', 'Jay Devore', '978-1305251809', 'Mathematics', 2015, 3);
INSERT INTO library_books VALUES (10, 'Computer Networks', 'Andrew Tanenbaum', '978-0132126953', 'Computer Science', 2010, 0);

-- ============================================================
-- 12. BOOK_LOANS
-- ============================================================
CREATE TABLE book_loans (
    loan_id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    loan_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    return_date TEXT,
    FOREIGN KEY (book_id) REFERENCES library_books(book_id),
    FOREIGN KEY (student_id) REFERENCES students(student_id)
);

INSERT INTO book_loans VALUES (1, 1, 1, '2024-09-10', '2024-10-10', '2024-10-05');
INSERT INTO book_loans VALUES (2, 2, 3, '2024-09-15', '2024-10-15', '2024-10-20');
INSERT INTO book_loans VALUES (3, 1, 2, '2024-10-01', '2024-11-01', '2024-10-28');
INSERT INTO book_loans VALUES (4, 3, 4, '2024-09-20', '2024-10-20', '2024-10-18');
INSERT INTO book_loans VALUES (5, 4, 6, '2024-10-10', '2024-11-10', NULL);
INSERT INTO book_loans VALUES (6, 7, 1, '2024-11-01', '2024-12-01', '2024-11-25');
INSERT INTO book_loans VALUES (7, 1, 14, '2024-11-05', '2024-12-05', '2024-12-01');
INSERT INTO book_loans VALUES (8, 8, 14, '2024-11-10', '2024-12-10', NULL);
INSERT INTO book_loans VALUES (9, 5, 7, '2024-10-05', '2024-11-05', '2024-11-03');
INSERT INTO book_loans VALUES (10, 6, 9, '2024-09-25', '2024-10-25', '2024-10-24');
INSERT INTO book_loans VALUES (11, 10, 11, '2024-10-15', '2024-11-15', NULL);
INSERT INTO book_loans VALUES (12, 9, 12, '2024-11-01', '2024-12-01', '2024-11-28');
INSERT INTO book_loans VALUES (13, 2, 1, '2025-01-20', '2025-02-20', NULL);
INSERT INTO book_loans VALUES (14, 1, 19, '2025-01-25', '2025-02-25', NULL);
INSERT INTO book_loans VALUES (15, 3, 18, '2024-10-01', '2024-11-01', '2024-10-30');

-- ============================================================
-- USEFUL VIEWS FOR PRACTICE
-- ============================================================

-- Student transcript view
CREATE VIEW student_transcript AS
SELECT
    s.student_id,
    s.first_name || ' ' || s.last_name AS student_name,
    c.course_name,
    g.total_score,
    g.letter_grade,
    e.semester
FROM students s
JOIN enrollments e ON s.student_id = e.student_id
JOIN courses c ON e.course_id = c.course_id
LEFT JOIN grades g ON e.enrollment_id = g.enrollment_id;

-- Course roster view
CREATE VIEW course_roster AS
SELECT
    c.course_name,
    p.first_name || ' ' || p.last_name AS professor_name,
    COUNT(e.student_id) AS enrolled_students,
    e.semester
FROM courses c
LEFT JOIN professors p ON c.professor_id = p.professor_id
LEFT JOIN enrollments e ON c.course_id = e.course_id
GROUP BY c.course_id, e.semester;
