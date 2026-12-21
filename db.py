import sqlite3
import re

bakeries_data = [
    ('Ам!', 'Набережная реки Карповки, 5 к17 лит А', 'am_karpovka@pekarta.ru', 'am12345'),
    ('Хлебник', 'Проспект Медиков, 9Б', 'hlebnik_medikov@pekarta.ru', 'hleb9b'),
    ('Городские пекарни', 'Аптекарский проспект, 8', 'gorpek_aptek@pekarta.ru', 'gor888'),
    ('Цех85', 'Улица Профессора Попова, 23', 'ceh85_popova@pekarta.ru', 'ceh2323'),
    ('Uppetit', 'Проспект Медиков, 5', 'uppetit_medikov@pekarta.ru', 'upp555'),
    ('Хлебник', 'Набережная реки Карповки, 10', 'hlebnik_karpovka@pekarta.ru', 'hleb10'),
    ('Цех85', 'Большой проспект П.С., 104', 'ceh85_bolshoy@pekarta.ru', 'ceh104'),
    ('Тили-тесто', 'Большой проспект П.С., 98', 'tilitesto_ps@pekarta.ru', 'tili98'),
    ('Буше', 'Улица Льва Толстого, 1/3', 'bushe_tolstogo@pekarta.ru', 'bushe13'),
    ('Булочные Ф. Вольчека', 'Улица Льва Толстого, 4', 'volchek_tolstogo@pekarta.ru', 'volchek4')
]

pastry_types_data = [
    ('торт',), ('пирожное',), ('эклер',), ('кекс',), ('печенье',), ('слойка',), ('хлеб',), ('пирожки',), ('чебурек',), 
]

def make_table_name(name, address):
    street = address.split(',')[0]
    raw = f"{name}_{street}".lower()
    clean = re.sub(r'[^a-zа-яё0-9]+', '_', raw).strip('_')
    return f"menu_{clean}"

conn = sqlite3.connect('database.db')
cursor = conn.cursor()
cursor.execute('PRAGMA foreign_keys = ON;')

cursor.execute('''
CREATE TABLE IF NOT EXISTS bakeries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    table_name TEXT NOT NULL UNIQUE,
    admin_email TEXT NOT NULL UNIQUE,
    admin_password TEXT NOT NULL
)
''')

cursor.execute('''
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    password TEXT NOT NULL
)
''')

cursor.execute('''
CREATE TABLE IF NOT EXISTS pastry_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
)
''')

cursor.executemany('INSERT OR IGNORE INTO pastry_types (name) VALUES (?)', pastry_types_data)

for name, address, email, password in bakeries_data:
    t_name = make_table_name(name, address)
    cursor.execute('''
        INSERT OR IGNORE INTO bakeries (name, address, table_name, admin_email, admin_password)
        VALUES (?, ?, ?, ?, ?)
    ''', (name, address, t_name, email, password))
    
    cursor.execute(f'''
    CREATE TABLE IF NOT EXISTS "{t_name}" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        type_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0 AND quantity <= 10),
        updated_at TEXT NOT NULL DEFAULT (strftime('%H:%M', 'now', 'localtime')),
        FOREIGN KEY (type_id) REFERENCES pastry_types (id)
    )
    ''')

cursor.execute('''
INSERT OR IGNORE INTO "menu_буше_улица_льва_толстого" (name, type_id, quantity, updated_at)
VALUES (
    'Большой вензель с малиной',
    (SELECT id FROM pastry_types WHERE name = 'торт'),
    7,
    '10:15'
)
''')

conn.commit()
conn.close()