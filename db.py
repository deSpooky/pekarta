import sqlite3

bakeries_data = [
    ('Ам!', 'Набережная реки Карповки, 5 к17 лит А'),
    ('Хлебник', 'Проспект Медиков, 9Б'),
    ('Городские пекарни', 'Аптекарский проспект, 8'),
    ('Цех85', 'Улица Профессора Попова, 23'),
    ('Uppetit', 'Проспект Медиков, 5'),
    ('Хлебник', 'Набережная реки Карповки, 10'),
    ('Цех85', 'Большой проспект П.С., 104'),
    ('Тили-тесто', 'Большой проспект П.С., 98'),
    ('Буше', 'Улица Льва Толстого, 1/3'),
    ('Булочные Ф. Вольчека', 'Улица Льва Толстого, 4')
]

conn = sqlite3.connect('database.db')
cursor = conn.cursor()

cursor.execute('''
CREATE TABLE IF NOT EXISTS bakeries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT NOT NULL
)
''')

cursor.executemany('''
INSERT INTO bakeries (name, address)
VALUES (?, ?)
''', bakeries_data)

cursor.execute('''
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    password TEXT NOT NULL
)
''')

conn.commit()
conn.close()