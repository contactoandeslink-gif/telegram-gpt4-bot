require('dotenv').config();
const { Telegraf } = require('telegraf');
const OpenAI = require('openai');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

// ==========================================
// Web Dashboard Setup (Express + Socket.io)
// ==========================================
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3001;

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Utility function to log to console and emit to web dashboard
function emitLog(type, message, data = null) {
    const logEntry = { type, message, data, timestamp: new Date() };
    console.log(`[${type.toUpperCase()}] ${message}`);
    // Send to all connected web clients
    io.emit('bot_log', logEntry);
}

io.on('connection', (socket) => {
    console.log('Nuevo cliente web conectado al dashboard.');
    socket.emit('bot_log', {
        type: 'system',
        message: 'Dashboard conectado al servidor local.',
        timestamp: new Date()
    });
});

// ==========================================
// OpenAI & Telegram Setup
// ==========================================
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);

// ==========================================
// Bot Logic
// ==========================================
bot.start((ctx) => {
    const username = ctx.from.username || ctx.from.first_name;
    emitLog('system', `Usuario ${username} inició interacción con el bot (/start).`);
    ctx.reply('¡Hola! Soy tu asistente IA potenciado por GPT-4. Envíame un mensaje y te responderé.');
});

bot.help((ctx) => {
    ctx.reply('Solo envíame cualquier pregunta o texto, y usaré GPT-4 para responderte.');
});

bot.on('text', async (ctx) => {
    const userMessage = ctx.message.text;
    const username = ctx.from.username || ctx.from.first_name;

    // Log user message
    emitLog('message_user', `Mensaje de @${username}`, { message: userMessage });

    try {
        await ctx.sendChatAction('typing');

        const completion = await openai.chat.completions.create({
            model: 'gpt-4',
            messages: [
                { role: 'system', content: 'Eres un asistente útil y amable en Telegram.' },
                { role: 'user', content: userMessage },
            ],
        });

        const aiResponse = completion.choices[0].message.content;

        // Log AI response
        emitLog('message_ai', `Respuesta enviada a @${username}`, { message: aiResponse });

        await ctx.reply(aiResponse);

    } catch (error) {
        emitLog('error', `Error OpenAI/Telegram procesando mensaje de @${username}`, { message: error.message });

        if (error.status === 401) {
            ctx.reply('Error: API Key de OpenAI inválida. Por favor, verifica tu archivo .env.');
        } else {
            ctx.reply('Lo siento, hubo un error al procesar tu mensaje. Inténtalo de nuevo más tarde.');
        }
    }
});

bot.catch((err, ctx) => {
    emitLog('error', `Error Global de Telegraf`, { message: err.message });
});

// ==========================================
// Launch Servers
// ==========================================
server.listen(PORT, () => {
    console.log(`📡 Dashboard web corriendo en http://localhost:${PORT}`);
    emitLog('system', 'Servidor web integrado iniciado correctamente.');
});

bot.launch()
    .then(() => {
        emitLog('system', '🤖 Bot de Telegram conectado e iniciado correctamente.');
    })
    .catch((err) => {
        emitLog('error', `Error crítico al iniciar el bot de Telegram`, { message: err.message });
        console.error('Error al iniciar el bot:', err);
    });

// Enable graceful stop
process.once('SIGINT', () => {
    emitLog('system', 'Apagando el servidor local...');
    bot.stop('SIGINT');
    server.close();
});
process.once('SIGTERM', () => {
    bot.stop('SIGTERM');
    server.close();
});
