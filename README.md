# Transpilador de código (JavaScript → Python)

## Ejecutar
```
npm install
npm start        # http://localhost:3000
npm run build    # genera dist/
```

## Árbol del proyecto
```
transpilador-codigo/
├── index.html
├── package.json
├── webpack.config.js
├── .babelrc
└── public/
    ├── css/main.css
    └── js/index.js
```

## Secciones de public/js/index.js
1. Referencias al DOM y alertas
2. Utilidades
3. Validaciones (campos, sintaxis, expresiones regulares)
4. Transpilador (separar líneas → convertir expresiones → cabeceras y sentencias)
5. Eventos (Transpilar, Limpiar, Copiar, Ejemplo)

## Limitaciones
No soporta clases, callbacks con `function` dentro de paréntesis, `do...while` ni `if` sin llaves.
