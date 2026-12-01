import $ from "jquery";
import "../css/main.css";

/* ===== Referencias ===== */
const $entrada = $("#entrada");
const $salida = $("#salida");
const $mensaje = $("#mensaje");

let temporizador;

/* ===== Mensajes ===== */
const mostrarMensaje = (texto, tipo = "") => {
  $mensaje.text(texto).attr("class", `mensaje ${tipo}`);

  clearTimeout(temporizador);
  temporizador = setTimeout(() => $mensaje.text(""), 4000);
};

/* ===== Contadores ===== */
const contar = (t) => (t.trim() ? t.split("\n").length : 0);

const actualizarContadores = () => {
  $("#contEntrada").text(`${contar($entrada.val())} líneas`);
  $("#contSalida").text(`${contar($salida.val())} líneas`);
};

/* ===== Validaciones ===== */
const validar = (codigo) => {
  if (!codigo.trim()) return "El campo de código está vacío.";

  if (/^\s*(def |import |echo |<\?php|#include)/m.test(codigo)) {
    return "El código no parece ser JavaScript.";
  }

  if (/\b(let|const|var)\s+\d/.test(codigo)) {
    return "Nombre de variable inválido.";
  }

  if (/\bconst\s+\w+\s*;/.test(codigo)) {
    return "const necesita un valor inicial.";
  }

  const limpio = codigo
    .replace(/\/\/.*$/gm, "")
    .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');

  if (/["'`]/.test(limpio.replace(/""/g, ""))) {
    return "Hay una cadena sin cerrar.";
  }

  const pares = { ")": "(", "]": "[", "}": "{" };
  const pila = [];

  for (const c of limpio) {
    if ("([{".includes(c)) {
      pila.push(c);
    } else if (pares[c] && pila.pop() !== pares[c]) {
      return `"${c}" no tiene pareja.`;
    }
  }

  return pila.length ? `"${pila.pop()}" sin cerrar.` : "";
};

/* ===== Reglas de conversión ===== */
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
  [/([{,]\s*)(\w+)\s*:/g, '$1"$2":'],
];

/* ===== Separar sumas ===== */
const partirSuma = (texto) => {
  const partes = [];
  let actual = "";
  let nivel = 0;

  for (const c of texto) {
    nivel += "([{".includes(c) - ")]}".includes(c);

    if (c === "+" && nivel === 0) {
      partes.push(actual.trim());
      actual = "";
    } else {
      actual += c;
    }
  }

  return [...partes, actual.trim()];
};

/* ===== Convertir expresiones ===== */
const convertirExpresion = (texto) => {
  const cadenas = [];
  const esCadena = (p) => /^§\d+§$/.test(p);

  let e = texto
    .replace(/`([^`]*)`/g, (_, s) => `f"${s.replace(/\$\{/g, "{")}"`)
    .replace(/f?"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (s) => {
      return `§${cadenas.push(s) - 1}§`;
    });

  reglas.forEach(([patron, cambio]) => {
    e = e.replace(patron, cambio);
  });

  const partes = partirSuma(e);

  if (partes.length > 1 && partes.some(esCadena)) {
    e = partes.map((p) => (esCadena(p) ? p : `str(${p})`)).join(" + ");
  }

  return e.replace(/§(\d+)§/g, (_, i) => cadenas[i]).trim();
};

/* ===== Convertir líneas ===== */
const convertirLinea = (l) => {
  const ex = convertirExpresion;
  let m;

  if ((m = l.match(/^function (\w+)\s*\((.*)\)\s*\{$/))) {
    return `def ${m[1]}(${m[2]}):`;
  }

  if ((m = l.match(/^(?:const|let|var) (\w+)\s*=\s*\((.*)\)\s*=>\s*\{$/))) {
    return `def ${m[1]}(${m[2]}):`;
  }

  if ((m = l.match(/^else if\s*\((.*)\)\s*\{$/))) return `elif ${ex(m[1])}:`;
  if ((m = l.match(/^if\s*\((.*)\)\s*\{$/))) return `if ${ex(m[1])}:`;
  if (/^else\s*\{$/.test(l)) return "else:";
  if ((m = l.match(/^while\s*\((.*)\)\s*\{$/))) return `while ${ex(m[1])}:`;

  if ((m = l.match(/^for\s*\((?:let|const|var)?\s*(\w+) of (.+)\)\s*\{$/))) {
    return `for ${m[1]} in ${ex(m[2])}:`;
  }

  if (
    (m = l.match(
      /^for\s*\((?:let|var)?\s*(\w+)\s*=\s*(.+?);\s*\w+\s*(<=?)\s*(.+?);.*\)\s*\{$/
    ))
  ) {
    return `for ${m[1]} in range(${m[2]}, ${
      m[3] === "<=" ? `${m[4]} + 1` : m[4]
    }):`;
  }

  if (/^try\s*\{$/.test(l)) return "try:";
  if ((m = l.match(/^catch\s*\((\w+)\)\s*\{$/))) {
    return `except Exception as ${m[1]}:`;
  }
  if (/^finally\s*\{$/.test(l)) return "finally:";

  if ((m = l.match(/^console\.log\((.*)\)$/))) return `print(${ex(m[1])})`;
  if ((m = l.match(/^(?:let|var) (\w+)$/))) return `${m[1]} = None`;

  if ((m = l.match(/^(?:let|const|var) (\w+)\s*=\s*(.+)$/))) {
    return `${m[1]} = ${ex(m[2])}`;
  }

  if ((m = l.match(/^(\w+)(\+\+|--)$/))) return `${m[1]} ${m[2][0]}= 1`;
  if ((m = l.match(/^return\s*(.*)$/))) return `return ${ex(m[1])}`.trim();
  if ((m = l.match(/^throw (.+)$/))) return `raise ${ex(m[1])}`;

  if ((m = l.match(/^([\w.[\]]+)\s*([+\-*/]?=)\s*(.+)$/))) {
    return `${m[1]} ${m[2]} ${ex(m[3])}`;
  }

  return ex(l);
};

/* ===== Transpilador ===== */
const transpilar = (codigo) => {
  const resultado = [];
  const pila = [];
  let nivel = 0;

  const escribir = (t) => resultado.push("    ".repeat(nivel) + t);

  const unido = codigo.replace(/[=(,]\s*[{[][^{}[\]]*[}\]]/g, (m) =>
    m.replace(/\s*\n\s*/g, " ")
  );

  for (let l of unido.split("\n")) {
    l = l.trim().replace(/;$/, "");

    if (l.startsWith("//")) {
      escribir(`#${l.slice(2)}`);
      continue;
    }

    if (l.startsWith("}")) {
      const cerrado = pila.pop();
      nivel -= cerrado?.sw && !cerrado.casos ? 0 : 1;
      l = l.slice(1).trim();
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

      escribir(
        m[1]
          ? `${actual.casos > 1 ? "elif" : "if"} ${actual.sw} == ${convertirExpresion(m[1])}:`
          : "else:"
      );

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

/* ===== Copiar al portapapeles ===== */
const copiarTexto = async () => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText($salida.val());
    return;
  }

  $salida.trigger("select");
  $salida[0].setSelectionRange(0, $salida.val().length);

  if (!document.execCommand("copy")) {
    throw new Error("No se pudo copiar");
  }
};

/* ===== Eventos (cuando el DOM está listo) ===== */
$(() => {
  $("#btnTranspilar").on("click", () => {
    const error = validar($entrada.val());

    $salida.val(error ? "" : transpilar($entrada.val()));
    mostrarMensaje(
      error || "Código transpilado correctamente.",
      error ? "error" : "exito"
    );
    actualizarContadores();
  });

  $("#btnLimpiar").on("click", () => {
    $entrada.val("");
    $salida.val("");
    mostrarMensaje("Formulario limpio.", "aviso");
    actualizarContadores();
  });

  $("#btnEjemplo").on("click", () => {
    $entrada.val('console.log("Hola mundo");');
    actualizarContadores();
  });

  $("#btnCopiar").on("click", async () => {
    if (!$salida.val().trim()) {
      mostrarMensaje("No hay código para copiar.", "aviso");
      return;
    }

    try {
      await copiarTexto();
      mostrarMensaje("¡Código copiado correctamente!", "exito");
    } catch {
      mostrarMensaje("No se pudo copiar el código.", "error");
    } finally {
      $salida[0].setSelectionRange(0, 0);
    }
  });

  $(".probar").on("click", function () {
    const ejemplo = $(this).closest("tr").find("pre").text();

    if (!ejemplo) return;

    $entrada.val(ejemplo);
    $salida.val("");
    actualizarContadores();

    $("html, body").animate({ scrollTop: $entrada.offset().top }, 400);
  });

  $entrada.on("input", actualizarContadores);

  actualizarContadores();
});