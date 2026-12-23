const express = require('express')
const sqlite3 = require('sqlite3').verbose()
const path = require('path')
const NodeGeocoder = require('node-geocoder')

const app = express()
const db = new sqlite3.Database('./database.db')

const geocoder = NodeGeocoder({
    provider: 'openstreetmap',
    fetch: (url, options) => {
        return fetch(url, {
            ...options,
            headers: {
                ...options?.headers,
                'User-Agent': 'PekartaApp/1.0 (contact@pekarta.ru)'
            }
        })
    }
})

async function geocodeMissingBakeries() {
    db.all('SELECT id, address FROM bakeries WHERE lat IS NULL OR lng IS NULL', [], async (err, rows) => {
        if (err || rows.length === 0) return

        for (const bakery of rows) {
            try {
                const cleanAddress = bakery.address.replace(/\s+лит\s+[А-Яа-яA-Za-z0-9]+/i, '').trim()
                let res = await geocoder.geocode(`Санкт-Петербург, ${cleanAddress}`)

                if (!res || res.length === 0) {
                    await new Promise(resolve => setTimeout(resolve, 1100))
                    const fallbackAddress = cleanAddress.replace(/\s*к\s*\d+/i, '').trim()
                    res = await geocoder.geocode(`Санкт-Петербург, ${fallbackAddress}`)
                }

                if (res && res.length > 0) {
                    const { latitude, longitude } = res[0]
                    db.run('UPDATE bakeries SET lat = ?, lng = ? WHERE id = ?', [latitude, longitude, bakery.id])
                }

                await new Promise(resolve => setTimeout(resolve, 1100))
            } catch (error) {
                console.error(error.message)
            }
        }
    })
}

geocodeMissingBakeries()

app.use(express.urlencoded({ extended: true }))
app.use(express.json())
app.use('/leaflet', express.static(path.join(__dirname, 'node_modules/leaflet/dist')))
app.use('/routing', express.static(path.join(__dirname, 'node_modules/leaflet-routing-machine/dist')))

function getCookie(req, name) {
    const cookieHeader = req.headers.cookie
    if (!cookieHeader) return null
    const cookies = cookieHeader.split(';').reduce((acc, item) => {
        const [k, v] = item.trim().split('=')
        acc[k] = v
        return acc
    }, {})
    return cookies[name] || null
}

function requireBakeryAuth(req, res, next) {
    const bakeryId = getCookie(req, 'bakery_id')
    if (!bakeryId) return res.redirect('/login')

    db.get('SELECT * FROM bakeries WHERE id = ?', [bakeryId], (err, bakery) => {
        if (err || !bakery) return res.redirect('/login')
        req.bakery = bakery
        next()
    })
}

app.get('/', (req, res) => {
    res.send(`
        <h1>Привет! Я - Пекарта. И я легенда в поиске выпечки!</h1>
        <a href="/map">Открыть карту</a> | <a href="/login">Войти</a> | <a href="/signup">Зарегистрироваться</a>
    `)
})

app.get('/signup', (req, res) => {
    res.sendFile(path.join(__dirname, 'signup.html'))
})

app.post('/signup', (req, res) => {
    const { name, email, password } = req.body
    db.run(`INSERT INTO users (name, email, password) VALUES (?, ?, ?)`, [name, email, password], function(err) {
        if (err) return res.send(`Ошибка регистрации! Возможно, такое имя уже занято. <br><a href="/signup">Назад</a>`)
        res.redirect('/login')
    })
})

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'login.html'))
})

app.post('/login', (req, res) => {
    const { email, password } = req.body

    db.get(`SELECT * FROM bakeries WHERE admin_email = ? AND admin_password = ?`, [email, password], (err, bakery) => {
        if (err) return res.send(`Ошибка базы данных: ${err.message}`)
        
        if (bakery) {
            res.setHeader('Set-Cookie', `bakery_id=${bakery.id}; Path=/; HttpOnly`)
            return res.redirect('/admin')
        }

        db.get(`SELECT * FROM users WHERE email = ? AND password = ?`, [email, password], (err, user) => {
            if (err) return res.send(`Ошибка базы данных: ${err.message}`)
            if (!user) return res.send(`Неверный email или пароль! <br><a href="/login">Попробовать снова</a>`)
            res.redirect('/map')
        })
    })
})

app.get('/logout', (req, res) => {
    res.setHeader('Set-Cookie', 'bakery_id=; Path=/; Max-Age=0')
    res.redirect('/login')
})

app.get('/admin', requireBakeryAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'))
})

app.get('/api/admin/data', requireBakeryAuth, (req, res) => {
    const tableName = req.bakery.table_name

    db.all('SELECT * FROM pastry_types', [], (err, types) => {
        if (err) return res.status(500).json({ error: err.message })

        const sql = `
            SELECT m.id, m.name, m.price, m.quantity, m.updated_at, t.name AS type_name
            FROM "${tableName}" m
            JOIN pastry_types t ON m.type_id = t.id
            ORDER BY m.id DESC
        `
        db.all(sql, [], (err, items) => {
            if (err) return res.status(500).json({ error: err.message })
            res.json({
                bakery: { name: req.bakery.name, address: req.bakery.address },
                types,
                items
            })
        })
    })
})

app.post('/api/admin/items', requireBakeryAuth, (req, res) => {
    const { name, type_id, price, updated_at } = req.body
    const tableName = req.bakery.table_name

    if (!name || !type_id) return res.status(400).json({ error: 'Заполните все поля' })

    const itemPrice = Number(price) || 0
    const timeValue = updated_at || new Date().toTimeString().slice(0, 5)

    const sql = `
        INSERT INTO "${tableName}" (name, type_id, price, quantity, updated_at)
        VALUES (?, ?, ?, 0, ?)
    `
    db.run(sql, [name.trim(), type_id, itemPrice, timeValue], function(err) {
        if (err) return res.status(400).json({ error: 'Такая позиция уже есть в меню' })
        res.json({ success: true })
    })
})

app.post('/api/admin/items/:id/update', requireBakeryAuth, (req, res) => {
    const itemId = req.params.id
    const quantity = Number(req.body.quantity)
    const updated_at = req.body.updated_at
    const tableName = req.bakery.table_name

    if (isNaN(quantity) || quantity < 0 || quantity > 10) {
        return res.status(400).json({ error: 'Количество должно быть от 0 до 10' })
    }
    if (!updated_at || !/^\d{2}:\d{2}$/.test(updated_at)) {
        return res.status(400).json({ error: 'Укажите корректное время в формате ЧЧ:ММ' })
    }

    const sql = `
        UPDATE "${tableName}"
        SET quantity = ?, updated_at = ?
        WHERE id = ?
    `
    db.run(sql, [quantity, updated_at, itemId], function(err) {
        if (err) return res.status(500).json({ error: err.message })
        res.json({ success: true })
    })
})

app.get('/map', (req, res) => {
    res.sendFile(path.join(__dirname, 'map.html'))
})

app.get('/api/map/search', (req, res) => {
    const query = (req.query.q || '').trim().toLowerCase()

    db.all('SELECT id, name, address, lat, lng, table_name FROM bakeries WHERE lat IS NOT NULL AND lng IS NOT NULL', [], async (err, bakeries) => {
        if (err) return res.status(500).json({ error: err.message })

        try {
            const promises = bakeries.map(bakery => {
                return new Promise((resolve) => {
                    const bakeryMatches = query && bakery.name.toLowerCase().includes(query)

                    const sql = `
                        SELECT m.name, m.price, m.quantity, m.updated_at, t.name AS type_name
                        FROM "${bakery.table_name}" m
                        JOIN pastry_types t ON m.type_id = t.id
                        WHERE m.quantity > 0
                    `

                    db.all(sql, [], (err, items) => {
                        if (err) return resolve(null)

                        if (!query) {
                            return resolve({
                                id: bakery.id,
                                name: bakery.name,
                                address: bakery.address,
                                lat: bakery.lat,
                                lng: bakery.lng,
                                items: items || []
                            })
                        }

                        if (bakeryMatches) {
                            return resolve({
                                id: bakery.id,
                                name: bakery.name,
                                address: bakery.address,
                                lat: bakery.lat,
                                lng: bakery.lng,
                                items: items || []
                            })
                        }

                        const filteredItems = (items || []).filter(item =>
                            item.name.toLowerCase().includes(query) ||
                            item.type_name.toLowerCase().includes(query)
                        )

                        if (filteredItems.length === 0) {
                            return resolve(null)
                        }

                        resolve({
                            id: bakery.id,
                            name: bakery.name,
                            address: bakery.address,
                            lat: bakery.lat,
                            lng: bakery.lng,
                            items: filteredItems
                        })
                    })
                })
            })

            const results = await Promise.all(promises)
            const availableBakeries = results.filter(b => b !== null)
            
            res.json(availableBakeries)
        } catch (error) {
            res.status(500).json({ error: error.message })
        }
    })
})

app.listen(3000)