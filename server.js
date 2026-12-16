const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const db = new sqlite3.Database('./database.db');

app.use(express.urlencoded({ extended: true }));

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS bakeries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        address TEXT NOT NULL
    )`)
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        password TEXT NOT NULL
    )`)
})

app.get('/', (req, res) => {
    res.send(`
        <h1>Привет! Я - Пекарта. И я легенда в поиске выпечки!</h1>
        <a href="/login">Войти</a> | <a href="/signup">Зарегистрироваться</a>
    `)
})

app.get('/signup', (req, res) => {
    res.sendFile(path.join(__dirname, 'signup.html'))
})

app.post('/signup', (req, res) => {
    const { name, email, password } = req.body

    const sql = `INSERT INTO users (name, email, password) VALUES (?, ?, ?)`;
    db.run(sql, [name, email, password], function(err) {
        if (err) {
            return res.send(`Ошибка регистрации! Возможно, такое имя уже занято. <br><a href="/signup">Назад</a>`)
        }
        res.redirect('/login')
    })
})

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'login.html'));
})

app.post('/login', (req, res) => {
    const { email, password } = req.body

    const sql = `SELECT * FROM users WHERE email = ? AND password = ?`
    db.get(sql, [email, password], (err, user) => {
        if (err) {
            return res.send(`Ошибка базы данных: ${err.message}`)
        }
        if (!user) {
            return res.send(`Неверный email или пароль! <br><a href="/login">Попробовать снова</a>`)
        }
        res.send(`<h1>Добро пожаловать, ${user.name}!</h1>`)
    })
})

app.listen(3000, () => {})