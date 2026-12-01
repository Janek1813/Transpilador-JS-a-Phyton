import "../css/main.css";

/* ===== Referencias y alertas ===== */
const $ = (id) => document.getElementById(id);
const entrada = $("entrada");
const salida = $("salida");
const mensaje = $("mensaje");

let temporizador;
const mostrarMensaje = (texto, tipo = "") => {
  mensaje.textContent = texto;
  mensaje.className = `mensaje ${tipo}`;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (mensaje.textContent = ""), 4000);
};

const actualizarContadores = () => {
  const contar = (t) => (t.trim() ? t.split("\n").length : 0);
  $("contEntrada").textContent = `${contar(entrada.value)} líneas`;
  $("contSalida").textContent = `${contar(salida.value)} líneas`;
};

/* ===== Validaciones (devuelve "" si no hay errores) ===== */
const validar = (codigo) => {
  if (!codigo.trim()) return "El campo de código está vacío.";
  if (/^\s*(def |import |echo |<\?php|#include)/m.test(codigo)) return "El código no parece ser JavaScript.";
  if (/\b(let|const|var)\s+\d/.test(codigo)) return "Nombre de variable inválido.";
  if (/\bconst\s+\w+\s*;/.test(codigo)) return "const necesita un valor inicial.";

  // Quita comentarios y cadenas para revisar comillas y paréntesis
  const limpio = codigo.replace(/\/\/.*$/gm, "").replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  if (/["'`]/.test(limpio.replace(/""/g, ""))) return "Hay una cadena sin cerrar.";

  const pares = { ")": "(", "]": "[", "}": "{" };
  const pila = [];
  for (const c of limpio) {
    if ("([{".includes(c)) pila.push(c);
    else if (pares[c] && pila.pop() !== pares[c]) return `"${c}" no tiene pareja.`;
  }
  return pila.length ? `"${pila.pop()}" sin cerrar.` : "";
};

/* ===== Transpilador ===== */
const reglas = [
  [/===/g, "=="],
  [/!==/g, "!="],
  [/\s*&&\s*/g, " and "],
  [/\s*\|\|\s*/g, " or "],
  [/!(?!=)/g, "not "],
  [/\btrue\b/g, "True"],
  [/\bfalse\b/g, "False"],
  [/\b(null|undefined)\b/g, "None"],
  [/\bnew Error\(/g, "Exception("],
  [/\.push\(/g, ".append("],
  [/\.toUpperCase\(\)/g, ".upper()"],
  [/\.toLowerCase\(\)/g, ".lower()"],
  [/([\w.]+)\.length\b/g, "len($1)"],
  [/([{,]\s*)(\w+)\s*:/g, '$1"$2":'], // claves de objeto
];

// Divide por "+" sin cortar lo que está dentro de paréntesis
const partirSuma = (texto) => {
  const partes = [];
  let actual = "";
  let nivel = 0;
  for (const c of texto) {
    nivel += "([{".includes(c) - ")]}".includes(c);
    if (c === "+" && nivel === 0) {
      partes.push(actual.trim());
      actual = "";
    } else actual += c;
  }
  return [...partes, actual.trim()];
};

const convertirExpresion = (texto) => {
  const cadenas = [];
  const esCadena = (p) => /^§\d+§$/.test(p);

  // Plantillas a f-strings y protección de cadenas
  let e = texto
    .replace(/`([^`]*)`/g, (_, s) => `f"${s.replace(/\$\{/g, "{")}"`)
    .replace(/f?"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (s) => `§${cadenas.push(s) - 1}§`);

  reglas.forEach(([patron, cambio]) => (e = e.replace(patron, cambio)));

  // Concatenación: "Hola " + nombre -> "Hola " + str(nombre)
  const partes = partirSuma(e);
  if (partes.length > 1 && partes.some(esCadena)) {
    e = partes.map((p) => (esCadena(p) ? p : `str(${p})`)).join(" + ");
  }
  return e.replace(/§(\d+)§/g, (_, i) => cadenas[i]).trim();
};

const convertirLinea = (l) => {
  const ex = convertirExpresion;
  let m;
  if ((m = l.match(/^function (\w+)\s*\((.*)\)\s*\{$/))) return `def ${m[1]}(${m[2]}):`;
  if ((m = l.match(/^(?:const|let|var) (\w+)\s*=\s*\((.*)\)\s*=>\s*\{$/))) return `def ${m[1]}(${m[2]}):`;
  if ((m = l.match(/^else if\s*\((.*)\)\s*\{$/))) return `elif ${ex(m[1])}:`;
  if ((m = l.match(/^if\s*\((.*)\)\s*\{$/))) return `if ${ex(m[1])}:`;
  if (/^else\s*\{$/.test(l)) return "else:";
  if ((m = l.match(/^while\s*\((.*)\)\s*\{$/))) return `while ${ex(m[1])}:`;
  if ((m = l.match(/^for\s*\((?:let|const|var)?\s*(\w+) of (.+)\)\s*\{$/))) return `for ${m[1]} in ${ex(m[2])}:`;
  if ((m = l.match(/^for\s*\((?:let|var)?\s*(\w+)\s*=\s*(.+?);\s*\w+\s*(<=?)\s*(.+?);.*\)\s*\{$/))) {
    return `for ${m[1]} in range(${m[2]}, ${m[3] === "<=" ? `${m[4]} + 1` : m[4]}):`;
  }
  if (/^try\s*\{$/.test(l)) return "try:";
  if ((m = l.match(/^catch\s*\((\w+)\)\s*\{$/))) return `except Exception as ${m[1]}:`;
  if (/^finally\s*\{$/.test(l)) return "finally:";
  if ((m = l.match(/^console\.log\((.*)\)$/))) return `print(${ex(m[1])})`;
  if ((m = l.match(/^(?:let|var) (\w+)$/))) return `${m[1]} = None`;
  if ((m = l.match(/^(?:let|const|var) (\w+)\s*=\s*(.+)$/))) return `${m[1]} = ${ex(m[2])}`;
  if ((m = l.match(/^(\w+)(\+\+|--)$/))) return `${m[1]} ${m[2][0]}= 1`;
  if ((m = l.match(/^return\s*(.*)$/))) return `return ${ex(m[1])}`.trim();
  if ((m = l.match(/^throw (.+)$/))) return `raise ${ex(m[1])}`;
  if ((m = l.match(/^([\w.[\]]+)\s*([+\-*/]?=)\s*(.+)$/))) return `${m[1]} ${m[2]} ${ex(m[3])}`;
  return ex(l);
};

const transpilar = (codigo) => {
  const resultado = [];
  const pila = []; // "bloque" o { sw: variable, casos: n }
  let nivel = 0;
  const escribir = (t) => resultado.push("    ".repeat(nivel) + t);

  // Une en una sola línea los objetos y arrays escritos en varias líneas
  const unido = codigo.replace(/[=(,]\s*[{[][^{}[\]]*[}\]]/g, (m) => m.replace(/\s*\n\s*/g, " "));

  for (let l of unido.split("\n")) {
    l = l.trim().replace(/;$/, "");
    if (l.startsWith("//")) {
      escribir(`#${l.slice(2)}`);
      continue;
    }
    if (l.startsWith("}")) {
      const cerrado = pila.pop();
      nivel -= cerrado?.sw && !cerrado.casos ? 0 : 1;
      l = l.slice(1).trim(); // por si es "} else {"
    }
    if (!l) continue;

    const actual = pila[pila.length - 1];
    let m;
    if ((m = l.match(/^switch\s*\((.*)\)\s*\{$/))) {
      pila.push({ sw: convertirExpresion(m[1]), casos: 0 });
      continue;
    }
    if (actual?.sw && (m = l.match(/^(?:case (.+?)|default)\s*:$/))) {
      if (actual.casos++) nivel--;
      escribir(m[1] ? `${actual.casos > 1 ? "elif" : "if"} ${actual.sw} == ${convertirExpresion(m[1])}:` : "else:");
      nivel++;
      continue;
    }
    if (actual?.sw && l === "break") continue;

    escribir(convertirLinea(l));
    if (l.endsWith("{")) {
      pila.push("bloque");
      nivel++;
    }
  }
  return resultado.join("\n");
};

$("btnTranspilar").addEventListener("click", () => {
  const error = validar(entrada.value);
  salida.value = error ? "" : transpilar(entrada.value);
  mostrarMensaje(error || "Código transpilado correctamente.", error ? "error" : "exito");
  actualizarContadores();
});

$("btnLimpiar").addEventListener("click", () => {
  entrada.value = salida.value = "";
  mostrarMensaje("Formulario limpio.", "aviso");
  actualizarContadores();
});

$("btnEjemplo").addEventListener("click", () => {
  entrada.value = EJEMPLO;
  actualizarContadores();
});

$("btnCopiar").addEventListener("click", async () => {
  if (!salida.value) return mostrarMensaje("No hay código para copiar.", "aviso");
  try {
    await navigator.clipboard.writeText(salida.value);
    mostrarMensaje("Código copiado al portapapeles.", "exito");
  } catch {
    mostrarMensaje("No se pudo copiar el código.", "error");
  }
});

// Botones "Probar" de la tabla: cargan el ejemplo de esa fila
document.querySelectorAll(".probar").forEach((boton) =>
  boton.addEventListener("click", () => {
    entrada.value = boton.closest("tr").querySelector("pre").textContent;
    salida.value = "";
    actualizarContadores();
    entrada.scrollIntoView({ behavior: "smooth" });
  })
);

entrada.addEventListener("input", actualizarContadores);
actualizarContadores();