import { createRequire } from "node:module";
import { aj as __commonJS, ah as getComponentSchema, aA as packDefaultDefinition } from "./chunk-CH7trMQ7.js";
import { ServerResponse } from "node:http";
import { Http2ServerRequest, constants } from "node:http2";
import { Readable } from "node:stream";
import { p as plannedCurrency, n as normalizeComponentSpec } from "./chunk-Cogf6zM3.js";
import { b3 as resolveRef } from "./chunk-BrAuMUJC.js";
import { v as validateTableBatch, i as indexComponentReferences, c as componentRef, n as normalizeType } from "./chunk-Dfyhq6PR.js";
import { x as pageIconError, y as lintComponents, e as encodeComponentParent, b as introducedLintFindings, l as lintComponentSlots, z as validateAppStructure, A as isModalV2Type, d as decodeComponentParent, B as minimumTextHeight, C as unifyChartAccents, t as slotFindingKey } from "./chunk-AFZuiu-N.js";
import { j as lintComponentStateBindings, r as retiredUi2Name } from "./chunk-CTe8G00x.js";
import { e as normalizeQueryToggles, t as toggleRewriteWarning, i as issueMessages, q as queryToggleIssues, d as normalizeQueryOptions, v as validateQueryOptions } from "./chunk-CoM2nfYL.js";
import { p as parseExpression } from "./chunk-CLlSUCYI.js";
createRequire(import.meta.url);
var require_ipaddr = __commonJS({
  "node_modules/ipaddr.js/lib/ipaddr.js"(exports, module) {
    (function() {
      var expandIPv6, ipaddr, ipv4Part, ipv4Regexes, ipv6Part, ipv6Regexes, matchCIDR, root, zoneIndex;
      ipaddr = {};
      root = this;
      if (typeof module !== "undefined" && module !== null && module.exports) {
        module.exports = ipaddr;
      } else {
        root["ipaddr"] = ipaddr;
      }
      matchCIDR = function(first, second, partSize, cidrBits) {
        var part, shift;
        if (first.length !== second.length) {
          throw new Error("ipaddr: cannot match CIDR for objects with different lengths");
        }
        part = 0;
        while (cidrBits > 0) {
          shift = partSize - cidrBits;
          if (shift < 0) {
            shift = 0;
          }
          if (first[part] >> shift !== second[part] >> shift) {
            return false;
          }
          cidrBits -= partSize;
          part += 1;
        }
        return true;
      };
      ipaddr.subnetMatch = function(address, rangeList, defaultName) {
        var k, len, rangeName, rangeSubnets, subnet;
        if (defaultName == null) {
          defaultName = "unicast";
        }
        for (rangeName in rangeList) {
          rangeSubnets = rangeList[rangeName];
          if (rangeSubnets[0] && !(rangeSubnets[0] instanceof Array)) {
            rangeSubnets = [rangeSubnets];
          }
          for (k = 0, len = rangeSubnets.length; k < len; k++) {
            subnet = rangeSubnets[k];
            if (address.kind() === subnet[0].kind()) {
              if (address.match.apply(address, subnet)) {
                return rangeName;
              }
            }
          }
        }
        return defaultName;
      };
      ipaddr.IPv4 = (function() {
        function IPv4(octets) {
          var k, len, octet;
          if (octets.length !== 4) {
            throw new Error("ipaddr: ipv4 octet count should be 4");
          }
          for (k = 0, len = octets.length; k < len; k++) {
            octet = octets[k];
            if (!(0 <= octet && octet <= 255)) {
              throw new Error("ipaddr: ipv4 octet should fit in 8 bits");
            }
          }
          this.octets = octets;
        }
        IPv4.prototype.kind = function() {
          return "ipv4";
        };
        IPv4.prototype.toString = function() {
          return this.octets.join(".");
        };
        IPv4.prototype.toNormalizedString = function() {
          return this.toString();
        };
        IPv4.prototype.toByteArray = function() {
          return this.octets.slice(0);
        };
        IPv4.prototype.match = function(other, cidrRange) {
          var ref;
          if (cidrRange === void 0) {
            ref = other, other = ref[0], cidrRange = ref[1];
          }
          if (other.kind() !== "ipv4") {
            throw new Error("ipaddr: cannot match ipv4 address with non-ipv4 one");
          }
          return matchCIDR(this.octets, other.octets, 8, cidrRange);
        };
        IPv4.prototype.SpecialRanges = {
          unspecified: [[new IPv4([0, 0, 0, 0]), 8]],
          broadcast: [[new IPv4([255, 255, 255, 255]), 32]],
          multicast: [[new IPv4([224, 0, 0, 0]), 4]],
          linkLocal: [[new IPv4([169, 254, 0, 0]), 16]],
          loopback: [[new IPv4([127, 0, 0, 0]), 8]],
          carrierGradeNat: [[new IPv4([100, 64, 0, 0]), 10]],
          "private": [[new IPv4([10, 0, 0, 0]), 8], [new IPv4([172, 16, 0, 0]), 12], [new IPv4([192, 168, 0, 0]), 16]],
          reserved: [[new IPv4([192, 0, 0, 0]), 24], [new IPv4([192, 0, 2, 0]), 24], [new IPv4([192, 88, 99, 0]), 24], [new IPv4([198, 51, 100, 0]), 24], [new IPv4([203, 0, 113, 0]), 24], [new IPv4([240, 0, 0, 0]), 4]]
        };
        IPv4.prototype.range = function() {
          return ipaddr.subnetMatch(this, this.SpecialRanges);
        };
        IPv4.prototype.toIPv4MappedAddress = function() {
          return ipaddr.IPv6.parse("::ffff:" + this.toString());
        };
        IPv4.prototype.prefixLengthFromSubnetMask = function() {
          var cidr, i, k, octet, stop, zeros, zerotable;
          zerotable = {
            0: 8,
            128: 7,
            192: 6,
            224: 5,
            240: 4,
            248: 3,
            252: 2,
            254: 1,
            255: 0
          };
          cidr = 0;
          stop = false;
          for (i = k = 3; k >= 0; i = k += -1) {
            octet = this.octets[i];
            if (octet in zerotable) {
              zeros = zerotable[octet];
              if (stop && zeros !== 0) {
                return null;
              }
              if (zeros !== 8) {
                stop = true;
              }
              cidr += zeros;
            } else {
              return null;
            }
          }
          return 32 - cidr;
        };
        return IPv4;
      })();
      ipv4Part = "(0?\\d+|0x[a-f0-9]+)";
      ipv4Regexes = {
        fourOctet: new RegExp("^" + ipv4Part + "\\." + ipv4Part + "\\." + ipv4Part + "\\." + ipv4Part + "$", "i"),
        longValue: new RegExp("^" + ipv4Part + "$", "i")
      };
      ipaddr.IPv4.parser = function(string) {
        var match, parseIntAuto, part, shift, value;
        parseIntAuto = function(string2) {
          if (string2[0] === "0" && string2[1] !== "x") {
            return parseInt(string2, 8);
          } else {
            return parseInt(string2);
          }
        };
        if (match = string.match(ipv4Regexes.fourOctet)) {
          return (function() {
            var k, len, ref, results;
            ref = match.slice(1, 6);
            results = [];
            for (k = 0, len = ref.length; k < len; k++) {
              part = ref[k];
              results.push(parseIntAuto(part));
            }
            return results;
          })();
        } else if (match = string.match(ipv4Regexes.longValue)) {
          value = parseIntAuto(match[1]);
          if (value > 4294967295 || value < 0) {
            throw new Error("ipaddr: address outside defined range");
          }
          return (function() {
            var k, results;
            results = [];
            for (shift = k = 0; k <= 24; shift = k += 8) {
              results.push(value >> shift & 255);
            }
            return results;
          })().reverse();
        } else {
          return null;
        }
      };
      ipaddr.IPv6 = (function() {
        function IPv6(parts, zoneId) {
          var i, k, l, len, part, ref;
          if (parts.length === 16) {
            this.parts = [];
            for (i = k = 0; k <= 14; i = k += 2) {
              this.parts.push(parts[i] << 8 | parts[i + 1]);
            }
          } else if (parts.length === 8) {
            this.parts = parts;
          } else {
            throw new Error("ipaddr: ipv6 part count should be 8 or 16");
          }
          ref = this.parts;
          for (l = 0, len = ref.length; l < len; l++) {
            part = ref[l];
            if (!(0 <= part && part <= 65535)) {
              throw new Error("ipaddr: ipv6 part should fit in 16 bits");
            }
          }
          if (zoneId) {
            this.zoneId = zoneId;
          }
        }
        IPv6.prototype.kind = function() {
          return "ipv6";
        };
        IPv6.prototype.toString = function() {
          return this.toNormalizedString().replace(/((^|:)(0(:|$))+)/, "::");
        };
        IPv6.prototype.toRFC5952String = function() {
          var bestMatchIndex, bestMatchLength, match, regex, string;
          regex = /((^|:)(0(:|$)){2,})/g;
          string = this.toNormalizedString();
          bestMatchIndex = 0;
          bestMatchLength = -1;
          while (match = regex.exec(string)) {
            if (match[0].length > bestMatchLength) {
              bestMatchIndex = match.index;
              bestMatchLength = match[0].length;
            }
          }
          if (bestMatchLength < 0) {
            return string;
          }
          return string.substring(0, bestMatchIndex) + "::" + string.substring(bestMatchIndex + bestMatchLength);
        };
        IPv6.prototype.toByteArray = function() {
          var bytes, k, len, part, ref;
          bytes = [];
          ref = this.parts;
          for (k = 0, len = ref.length; k < len; k++) {
            part = ref[k];
            bytes.push(part >> 8);
            bytes.push(part & 255);
          }
          return bytes;
        };
        IPv6.prototype.toNormalizedString = function() {
          var addr, part, suffix;
          addr = (function() {
            var k, len, ref, results;
            ref = this.parts;
            results = [];
            for (k = 0, len = ref.length; k < len; k++) {
              part = ref[k];
              results.push(part.toString(16));
            }
            return results;
          }).call(this).join(":");
          suffix = "";
          if (this.zoneId) {
            suffix = "%" + this.zoneId;
          }
          return addr + suffix;
        };
        IPv6.prototype.toFixedLengthString = function() {
          var addr, part, suffix;
          addr = (function() {
            var k, len, ref, results;
            ref = this.parts;
            results = [];
            for (k = 0, len = ref.length; k < len; k++) {
              part = ref[k];
              results.push(part.toString(16).padStart(4, "0"));
            }
            return results;
          }).call(this).join(":");
          suffix = "";
          if (this.zoneId) {
            suffix = "%" + this.zoneId;
          }
          return addr + suffix;
        };
        IPv6.prototype.match = function(other, cidrRange) {
          var ref;
          if (cidrRange === void 0) {
            ref = other, other = ref[0], cidrRange = ref[1];
          }
          if (other.kind() !== "ipv6") {
            throw new Error("ipaddr: cannot match ipv6 address with non-ipv6 one");
          }
          return matchCIDR(this.parts, other.parts, 16, cidrRange);
        };
        IPv6.prototype.SpecialRanges = {
          unspecified: [new IPv6([0, 0, 0, 0, 0, 0, 0, 0]), 128],
          linkLocal: [new IPv6([65152, 0, 0, 0, 0, 0, 0, 0]), 10],
          multicast: [new IPv6([65280, 0, 0, 0, 0, 0, 0, 0]), 8],
          loopback: [new IPv6([0, 0, 0, 0, 0, 0, 0, 1]), 128],
          uniqueLocal: [new IPv6([64512, 0, 0, 0, 0, 0, 0, 0]), 7],
          ipv4Mapped: [new IPv6([0, 0, 0, 0, 0, 65535, 0, 0]), 96],
          rfc6145: [new IPv6([0, 0, 0, 0, 65535, 0, 0, 0]), 96],
          rfc6052: [new IPv6([100, 65435, 0, 0, 0, 0, 0, 0]), 96],
          "6to4": [new IPv6([8194, 0, 0, 0, 0, 0, 0, 0]), 16],
          teredo: [new IPv6([8193, 0, 0, 0, 0, 0, 0, 0]), 32],
          reserved: [[new IPv6([8193, 3512, 0, 0, 0, 0, 0, 0]), 32]]
        };
        IPv6.prototype.range = function() {
          return ipaddr.subnetMatch(this, this.SpecialRanges);
        };
        IPv6.prototype.isIPv4MappedAddress = function() {
          return this.range() === "ipv4Mapped";
        };
        IPv6.prototype.toIPv4Address = function() {
          var high, low, ref;
          if (!this.isIPv4MappedAddress()) {
            throw new Error("ipaddr: trying to convert a generic ipv6 address to ipv4");
          }
          ref = this.parts.slice(-2), high = ref[0], low = ref[1];
          return new ipaddr.IPv4([high >> 8, high & 255, low >> 8, low & 255]);
        };
        IPv6.prototype.prefixLengthFromSubnetMask = function() {
          var cidr, i, k, part, stop, zeros, zerotable;
          zerotable = {
            0: 16,
            32768: 15,
            49152: 14,
            57344: 13,
            61440: 12,
            63488: 11,
            64512: 10,
            65024: 9,
            65280: 8,
            65408: 7,
            65472: 6,
            65504: 5,
            65520: 4,
            65528: 3,
            65532: 2,
            65534: 1,
            65535: 0
          };
          cidr = 0;
          stop = false;
          for (i = k = 7; k >= 0; i = k += -1) {
            part = this.parts[i];
            if (part in zerotable) {
              zeros = zerotable[part];
              if (stop && zeros !== 0) {
                return null;
              }
              if (zeros !== 16) {
                stop = true;
              }
              cidr += zeros;
            } else {
              return null;
            }
          }
          return 128 - cidr;
        };
        return IPv6;
      })();
      ipv6Part = "(?:[0-9a-f]+::?)+";
      zoneIndex = "%[0-9a-z]{1,}";
      ipv6Regexes = {
        zoneIndex: new RegExp(zoneIndex, "i"),
        "native": new RegExp("^(::)?(" + ipv6Part + ")?([0-9a-f]+)?(::)?(" + zoneIndex + ")?$", "i"),
        transitional: new RegExp("^((?:" + ipv6Part + ")|(?:::)(?:" + ipv6Part + ")?)" + (ipv4Part + "\\." + ipv4Part + "\\." + ipv4Part + "\\." + ipv4Part) + ("(" + zoneIndex + ")?$"), "i")
      };
      expandIPv6 = function(string, parts) {
        var colonCount, lastColon, part, replacement, replacementCount, zoneId;
        if (string.indexOf("::") !== string.lastIndexOf("::")) {
          return null;
        }
        zoneId = (string.match(ipv6Regexes["zoneIndex"]) || [])[0];
        if (zoneId) {
          zoneId = zoneId.substring(1);
          string = string.replace(/%.+$/, "");
        }
        colonCount = 0;
        lastColon = -1;
        while ((lastColon = string.indexOf(":", lastColon + 1)) >= 0) {
          colonCount++;
        }
        if (string.substr(0, 2) === "::") {
          colonCount--;
        }
        if (string.substr(-2, 2) === "::") {
          colonCount--;
        }
        if (colonCount > parts) {
          return null;
        }
        replacementCount = parts - colonCount;
        replacement = ":";
        while (replacementCount--) {
          replacement += "0:";
        }
        string = string.replace("::", replacement);
        if (string[0] === ":") {
          string = string.slice(1);
        }
        if (string[string.length - 1] === ":") {
          string = string.slice(0, -1);
        }
        parts = (function() {
          var k, len, ref, results;
          ref = string.split(":");
          results = [];
          for (k = 0, len = ref.length; k < len; k++) {
            part = ref[k];
            results.push(parseInt(part, 16));
          }
          return results;
        })();
        return {
          parts,
          zoneId
        };
      };
      ipaddr.IPv6.parser = function(string) {
        var addr, k, len, match, octet, octets, zoneId;
        if (ipv6Regexes["native"].test(string)) {
          return expandIPv6(string, 8);
        } else if (match = string.match(ipv6Regexes["transitional"])) {
          zoneId = match[6] || "";
          addr = expandIPv6(match[1].slice(0, -1) + zoneId, 6);
          if (addr.parts) {
            octets = [parseInt(match[2]), parseInt(match[3]), parseInt(match[4]), parseInt(match[5])];
            for (k = 0, len = octets.length; k < len; k++) {
              octet = octets[k];
              if (!(0 <= octet && octet <= 255)) {
                return null;
              }
            }
            addr.parts.push(octets[0] << 8 | octets[1]);
            addr.parts.push(octets[2] << 8 | octets[3]);
            return {
              parts: addr.parts,
              zoneId: addr.zoneId
            };
          }
        }
        return null;
      };
      ipaddr.IPv4.isIPv4 = ipaddr.IPv6.isIPv6 = function(string) {
        return this.parser(string) !== null;
      };
      ipaddr.IPv4.isValid = function(string) {
        try {
          new this(this.parser(string));
          return true;
        } catch (error1) {
          return false;
        }
      };
      ipaddr.IPv4.isValidFourPartDecimal = function(string) {
        if (ipaddr.IPv4.isValid(string) && string.match(/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){3}$/)) {
          return true;
        } else {
          return false;
        }
      };
      ipaddr.IPv6.isValid = function(string) {
        var addr;
        if (typeof string === "string" && string.indexOf(":") === -1) {
          return false;
        }
        try {
          addr = this.parser(string);
          new this(addr.parts, addr.zoneId);
          return true;
        } catch (error1) {
          return false;
        }
      };
      ipaddr.IPv4.parse = function(string) {
        var parts;
        parts = this.parser(string);
        if (parts === null) {
          throw new Error("ipaddr: string is not formatted like ip address");
        }
        return new this(parts);
      };
      ipaddr.IPv6.parse = function(string) {
        var addr;
        addr = this.parser(string);
        if (addr.parts === null) {
          throw new Error("ipaddr: string is not formatted like ip address");
        }
        return new this(addr.parts, addr.zoneId);
      };
      ipaddr.IPv4.parseCIDR = function(string) {
        var maskLength, match, parsed;
        if (match = string.match(/^(.+)\/(\d+)$/)) {
          maskLength = parseInt(match[2]);
          if (maskLength >= 0 && maskLength <= 32) {
            parsed = [this.parse(match[1]), maskLength];
            Object.defineProperty(parsed, "toString", {
              value: function() {
                return this.join("/");
              }
            });
            return parsed;
          }
        }
        throw new Error("ipaddr: string is not formatted like an IPv4 CIDR range");
      };
      ipaddr.IPv4.subnetMaskFromPrefixLength = function(prefix) {
        var filledOctetCount, j, octets;
        prefix = parseInt(prefix);
        if (prefix < 0 || prefix > 32) {
          throw new Error("ipaddr: invalid IPv4 prefix length");
        }
        octets = [0, 0, 0, 0];
        j = 0;
        filledOctetCount = Math.floor(prefix / 8);
        while (j < filledOctetCount) {
          octets[j] = 255;
          j++;
        }
        if (filledOctetCount < 4) {
          octets[filledOctetCount] = Math.pow(2, prefix % 8) - 1 << 8 - prefix % 8;
        }
        return new this(octets);
      };
      ipaddr.IPv4.broadcastAddressFromCIDR = function(string) {
        var cidr, i, ipInterfaceOctets, octets, subnetMaskOctets;
        try {
          cidr = this.parseCIDR(string);
          ipInterfaceOctets = cidr[0].toByteArray();
          subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
          octets = [];
          i = 0;
          while (i < 4) {
            octets.push(parseInt(ipInterfaceOctets[i], 10) | parseInt(subnetMaskOctets[i], 10) ^ 255);
            i++;
          }
          return new this(octets);
        } catch (error1) {
          throw new Error("ipaddr: the address does not have IPv4 CIDR format");
        }
      };
      ipaddr.IPv4.networkAddressFromCIDR = function(string) {
        var cidr, i, ipInterfaceOctets, octets, subnetMaskOctets;
        try {
          cidr = this.parseCIDR(string);
          ipInterfaceOctets = cidr[0].toByteArray();
          subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
          octets = [];
          i = 0;
          while (i < 4) {
            octets.push(parseInt(ipInterfaceOctets[i], 10) & parseInt(subnetMaskOctets[i], 10));
            i++;
          }
          return new this(octets);
        } catch (error1) {
          throw new Error("ipaddr: the address does not have IPv4 CIDR format");
        }
      };
      ipaddr.IPv6.parseCIDR = function(string) {
        var maskLength, match, parsed;
        if (match = string.match(/^(.+)\/(\d+)$/)) {
          maskLength = parseInt(match[2]);
          if (maskLength >= 0 && maskLength <= 128) {
            parsed = [this.parse(match[1]), maskLength];
            Object.defineProperty(parsed, "toString", {
              value: function() {
                return this.join("/");
              }
            });
            return parsed;
          }
        }
        throw new Error("ipaddr: string is not formatted like an IPv6 CIDR range");
      };
      ipaddr.isValid = function(string) {
        return ipaddr.IPv6.isValid(string) || ipaddr.IPv4.isValid(string);
      };
      ipaddr.parse = function(string) {
        if (ipaddr.IPv6.isValid(string)) {
          return ipaddr.IPv6.parse(string);
        } else if (ipaddr.IPv4.isValid(string)) {
          return ipaddr.IPv4.parse(string);
        } else {
          throw new Error("ipaddr: the address has neither IPv6 nor IPv4 format");
        }
      };
      ipaddr.parseCIDR = function(string) {
        try {
          return ipaddr.IPv6.parseCIDR(string);
        } catch (error1) {
          try {
            return ipaddr.IPv4.parseCIDR(string);
          } catch (error12) {
            throw new Error("ipaddr: the address has neither IPv6 nor IPv4 CIDR format");
          }
        }
      };
      ipaddr.fromByteArray = function(bytes) {
        var length;
        length = bytes.length;
        if (length === 4) {
          return new ipaddr.IPv4(bytes);
        } else if (length === 16) {
          return new ipaddr.IPv6(bytes);
        } else {
          throw new Error("ipaddr: the binary input is neither an IPv6 nor IPv4 address");
        }
      };
      ipaddr.process = function(string) {
        var addr;
        addr = this.parse(string);
        if (addr.kind() === "ipv6" && addr.isIPv4MappedAddress()) {
          return addr.toIPv4Address();
        } else {
          return addr;
        }
      };
    }).call(exports);
  }
});
createRequire(import.meta.url);
var X_ALREADY_SENT = "x-hono-already-sent";
var RequestError = class extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "RequestError";
  }
};
var nonJoinedHeaders = /* @__PURE__ */ new Set([
  "age",
  "authorization",
  "content-length",
  "content-type",
  "etag",
  "expires",
  "from",
  "host",
  "if-modified-since",
  "if-unmodified-since",
  "last-modified",
  "location",
  "max-forwards",
  "proxy-authorization",
  "referer",
  "retry-after",
  "server",
  "user-agent"
]);
var validHeaderName = /^[!#$%&'*+\-.^_`|~\dA-Za-z]+$/;
var isHttpWhitespace = (code) => code === 9 || code === 10 || code === 13 || code === 32;
var normalizeHeaderValue = (value) => {
  if (!isHttpWhitespace(value.charCodeAt(0)) && !isHttpWhitespace(value.charCodeAt(value.length - 1))) return value;
  let start = 0;
  let end = value.length;
  while (start < end && isHttpWhitespace(value.charCodeAt(start))) start++;
  while (end > start && isHttpWhitespace(value.charCodeAt(end - 1))) end--;
  return value.slice(start, end);
};
var forbiddenHeaderValue = /[\0\r\n]/;
var GlobalHeaders = globalThis.Headers;
var materializeHeaders = (rawHeaders, HeadersCtor = GlobalHeaders) => {
  const headers = new HeadersCtor();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = rawHeaders[i];
    if (!name.startsWith(":")) headers.append(name, rawHeaders[i + 1]);
  }
  return headers;
};
var RequestHeaders = class {
  #incoming;
  #rawHeaders;
  #headers;
  #invalidValue;
  constructor(incoming) {
    this.#incoming = incoming;
    if (incoming instanceof Http2ServerRequest) this.#rawHeaders = incoming.rawHeaders.slice();
  }
  get #lazyRawHeaders() {
    return this.#rawHeaders ??= this.#incoming.rawHeaders.slice();
  }
  get #native() {
    if (!this.#headers) {
      this.#headers = materializeHeaders(this.#lazyRawHeaders);
      this.#rawHeaders = void 0;
    }
    return this.#headers;
  }
  #normalizedName(name) {
    if (typeof name !== "string") return;
    if (!validHeaderName.test(name)) throw new TypeError(`Invalid header name: ${name}`);
    return name.toLowerCase();
  }
  #lookupHttp1(lowerName) {
    const headers = this.#incoming instanceof Http2ServerRequest ? void 0 : this.#incoming.headers;
    if (!headers || nonJoinedHeaders.has(lowerName) || lowerName === "set-cookie" || lowerName === "__proto__") return;
    if (!Object.hasOwn(headers, lowerName)) return null;
    const rawValue = headers[lowerName];
    if (typeof rawValue === "string") {
      const value = normalizeHeaderValue(rawValue);
      return forbiddenHeaderValue.test(value) ? void 0 : value;
    }
  }
  #lookup(rawHeaders, lowerName) {
    const separator = lowerName === "cookie" ? "; " : ", ";
    let value = null;
    for (let i = 0; i < rawHeaders.length; i += 2) {
      const rawName = rawHeaders[i];
      if (rawName.length === lowerName.length && rawName.toLowerCase() === lowerName) {
        const rawValue = normalizeHeaderValue(rawHeaders[i + 1]);
        if (forbiddenHeaderValue.test(rawValue)) {
          this.#invalidValue = true;
          return;
        }
        value = value === null ? rawValue : value + separator + rawValue;
      }
    }
    return value;
  }
  append(name, value) {
    this.#native.append(name, value);
  }
  delete(name) {
    this.#native.delete(name);
  }
  get(name) {
    const lowerName = this.#normalizedName(name);
    if (lowerName && !this.#headers && !this.#invalidValue) {
      const http1Value = this.#lookupHttp1(lowerName);
      if (http1Value !== void 0) return http1Value;
      const value = this.#lookup(this.#lazyRawHeaders, lowerName);
      if (value !== void 0) return value;
    }
    return this.#native.get(name);
  }
  has(name) {
    const lowerName = this.#normalizedName(name);
    if (lowerName && !this.#headers && !this.#invalidValue) {
      const http1Value = this.#lookupHttp1(lowerName);
      if (http1Value !== void 0) return http1Value !== null;
      const value = this.#lookup(this.#lazyRawHeaders, lowerName);
      if (value !== void 0) return value !== null;
    }
    return this.#native.has(name);
  }
  set(name, value) {
    this.#native.set(name, value);
  }
  getSetCookie() {
    return this.#native.getSetCookie();
  }
  keys() {
    return this.#native.keys();
  }
  values() {
    return this.#native.values();
  }
  entries() {
    return this.#native.entries();
  }
  forEach(callback, thisArg) {
    this.#native.forEach((value, key2) => {
      callback.call(thisArg, value, key2, this);
    });
  }
  [Symbol.iterator]() {
    return this.entries();
  }
};
Object.defineProperty(RequestHeaders.prototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Headers (lightweight) ${inspectFn(Object.fromEntries(this), {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(RequestHeaders.prototype, GlobalHeaders.prototype);
var newHeadersFromIncoming = (incoming) => globalThis.Headers === GlobalHeaders ? new RequestHeaders(incoming) : materializeHeaders(incoming.rawHeaders, globalThis.Headers);
var reValidRequestUrl = /^\/[!#$&-;=?-\[\]_a-z~]*$/;
var reDotSegment = /\/\.\.?(?:[/?#]|$)/;
var reValidHost = /^[a-z0-9._-]+(?::(?:[1-5]\d{3,4}|[6-9]\d{3}))?$/;
var reEncodedDotSegment = /\/(?:%2e(?:\.|%2e)?|\.%2e)(?=[/?#]|$)/i;
var validateRequestTarget = (target) => {
  const query = target.indexOf("?");
  const backslash = target.indexOf("\\");
  if (backslash !== -1 && (query === -1 || backslash < query)) throw new RequestError("Backslash in request path");
  const path = query === -1 ? target : target.slice(0, query);
  if (path.includes("%") && reEncodedDotSegment.test(path)) throw new RequestError("Encoded dot segment in request path");
};
var buildUrl = (scheme, host, incomingUrl) => {
  const url = `${scheme}://${host}${incomingUrl}`;
  if (!reValidHost.test(host)) {
    validateRequestTarget(incomingUrl);
    const urlObj = new URL(url);
    if (urlObj.hostname !== (host.includes(":") ? host.replace(/:\d+$/, "") : host).toLowerCase()) throw new RequestError("Invalid host header");
    return urlObj.href;
  } else if (incomingUrl.length === 0) return url + "/";
  else {
    if (incomingUrl.charCodeAt(0) !== 47) throw new RequestError("Invalid URL");
    if (!reValidRequestUrl.test(incomingUrl) || reDotSegment.test(incomingUrl)) {
      validateRequestTarget(incomingUrl);
      return new URL(url).href;
    }
    return url;
  }
};
var toRequestError = (e) => {
  if (e instanceof RequestError) return e;
  return new RequestError(e.message, { cause: e });
};
var GlobalRequest = global.Request;
var Request$1 = class Request$12 extends GlobalRequest {
  static [Symbol.hasInstance](instance) {
    if (this === Request$12) return instance instanceof GlobalRequest || Function.prototype[Symbol.hasInstance].call(this, instance);
    return Function.prototype[Symbol.hasInstance].call(this, instance);
  }
  constructor(input, options) {
    if (typeof input === "object" && getRequestCache in input) {
      const hasReplacementBody = options !== void 0 && "body" in options && options.body != null;
      if (input[bodyConsumedDirectlyKey] && !hasReplacementBody) throw new TypeError("Cannot construct a Request with a Request object that has already been used.");
      input = input[getRequestCache]();
    }
    if (typeof options?.body?.getReader !== "undefined") options.duplex ??= "half";
    super(input, options);
  }
};
var wrapBodyStream = /* @__PURE__ */ Symbol("wrapBodyStream");
var byteExactEncodings = /* @__PURE__ */ new Set([
  "latin1",
  "binary",
  "hex",
  "base64",
  "base64url"
]);
var isByteExactEncoding = (encoding) => encoding === null || byteExactEncodings.has(encoding);
var bodyBufferedBeforeDisconnectKey = /* @__PURE__ */ Symbol("bodyBufferedBeforeDisconnect");
var bodyBufferedLengthBeforeDisconnectKey = /* @__PURE__ */ Symbol("bodyBufferedLengthBeforeDisconnect");
var toBufferChunk = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding ?? "utf8");
var isRecoverableDisconnectedIncoming = (incoming) => !(incoming instanceof Http2ServerRequest) && !!incoming.complete && !!incoming.readableAborted && typeof incoming.read === "function" && isByteExactEncoding(incoming.readableEncoding);
var recordBodyBufferedBeforeDisconnect = (incoming) => {
  if (incoming.readableDidRead || !isRecoverableDisconnectedIncoming(incoming)) return;
  const incomingWithRecovery = incoming;
  incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] ??= incoming.readableLength;
};
var readBodyBufferedBeforeDisconnect = (incoming, chunks) => {
  if (incoming.readableDidRead && !chunks || !isRecoverableDisconnectedIncoming(incoming)) return;
  const incomingWithRecovery = incoming;
  if (incomingWithRecovery[bodyBufferedBeforeDisconnectKey] !== void 0) return incomingWithRecovery[bodyBufferedBeforeDisconnectKey];
  let result;
  const errored = incoming.errored;
  if (errored && errored.code !== "ECONNRESET") result = errored;
  else if (incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] !== void 0 && incoming.readableLength !== incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey]) result = newBodyUnusableError();
  else {
    const bodyChunks = chunks ?? [];
    let chunk;
    while ((chunk = incoming.read()) !== null) bodyChunks.push(toBufferChunk(chunk, incoming.readableEncoding));
    const buffer = bodyChunks.length === 1 ? bodyChunks[0] : Buffer.concat(bodyChunks);
    result = buffer;
    const contentLength = incoming.headers["content-length"];
    if (typeof contentLength === "string" && /^\d+$/.test(contentLength)) {
      const expectedLength = Number(contentLength);
      if (Number.isSafeInteger(expectedLength) && buffer.length !== expectedLength) result = newBodyUnusableError();
    }
  }
  incomingWithRecovery[bodyBufferedBeforeDisconnectKey] = result;
  return result;
};
var enqueueBufferedBody = (controller, buffered) => {
  if (buffered instanceof Error) {
    controller.error(buffered);
    return;
  }
  if (buffered.length > 0) controller.enqueue(buffered);
  controller.close();
};
var newRequestFromIncoming = (method, url, headers, incoming, abortController) => {
  const init = {
    method,
    headers,
    signal: abortController.signal
  };
  if (method === "TRACE") {
    init.method = "GET";
    const req = new Request$1(url, init);
    Object.defineProperty(req, "method", { get() {
      return "TRACE";
    } });
    return req;
  }
  if (!(method === "GET" || method === "HEAD")) if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) init.body = new ReadableStream({ start(controller) {
    controller.enqueue(incoming.rawBody);
    controller.close();
  } });
  else if (incoming[wrapBodyStream]) {
    let reader;
    init.body = new ReadableStream({ async pull(controller) {
      try {
        if (!reader) {
          const buffered = readBodyBufferedBeforeDisconnect(incoming);
          if (buffered !== void 0) {
            enqueueBufferedBody(controller, buffered);
            return;
          }
        }
        reader ||= Readable.toWeb(incoming).getReader();
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    } });
  } else {
    const buffered = readBodyBufferedBeforeDisconnect(incoming);
    if (buffered !== void 0) init.body = new ReadableStream({ start(controller) {
      enqueueBufferedBody(controller, buffered);
    } });
    else init.body = Readable.toWeb(incoming);
  }
  return new Request$1(url, init);
};
var getRequestCache = /* @__PURE__ */ Symbol("getRequestCache");
var requestCache = /* @__PURE__ */ Symbol("requestCache");
var incomingKey = /* @__PURE__ */ Symbol("incomingKey");
var urlKey = /* @__PURE__ */ Symbol("urlKey");
var methodKey = /* @__PURE__ */ Symbol("methodKey");
var headersKey = /* @__PURE__ */ Symbol("headersKey");
var abortControllerKey = /* @__PURE__ */ Symbol("abortControllerKey");
var signalControllerKey = /* @__PURE__ */ Symbol("signalControllerKey");
var getAbortController = /* @__PURE__ */ Symbol("getAbortController");
var abortRequest = /* @__PURE__ */ Symbol("abortRequest");
var bodyBufferKey = /* @__PURE__ */ Symbol("bodyBuffer");
var bodyReadPromiseKey = /* @__PURE__ */ Symbol("bodyReadPromise");
var bodyConsumedDirectlyKey = /* @__PURE__ */ Symbol("bodyConsumedDirectly");
var bodyLockReaderKey = /* @__PURE__ */ Symbol("bodyLockReader");
var abortReasonKey = /* @__PURE__ */ Symbol("abortReason");
var newBodyUnusableError = () => {
  return /* @__PURE__ */ new TypeError("Body is unusable");
};
var rejectBodyUnusable = () => {
  return Promise.reject(newBodyUnusableError());
};
var textDecoder = new TextDecoder();
var consumeBodyDirectOnce = (request) => {
  if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  request[bodyConsumedDirectlyKey] = true;
};
var toArrayBuffer = (buf) => {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};
var contentType = (request) => {
  return (request[headersKey] ||= newHeadersFromIncoming(request[incomingKey])).get("content-type") || "";
};
var methodTokenRegExp = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
var normalizeIncomingMethod = (method) => {
  if (typeof method !== "string" || method.length === 0) return "GET";
  switch (method) {
    case "DELETE":
    case "GET":
    case "HEAD":
    case "OPTIONS":
    case "PATCH":
    case "POST":
    case "PUT":
    case "QUERY":
      return method;
  }
  const upper = method.toUpperCase();
  switch (upper) {
    case "DELETE":
    case "GET":
    case "HEAD":
    case "OPTIONS":
    case "POST":
    case "PUT":
      return upper;
    default:
      return method;
  }
};
var validateDirectReadMethod = (method) => {
  if (!methodTokenRegExp.test(method)) return /* @__PURE__ */ new TypeError(`'${method}' is not a valid HTTP method.`);
  const normalized = method.toUpperCase();
  if (normalized === "CONNECT" || normalized === "TRACK" || normalized === "TRACE" && method !== "TRACE") return /* @__PURE__ */ new TypeError(`'${method}' HTTP method is unsupported.`);
};
var readBodyWithFastPath = (request, method, fromBuffer) => {
  if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  const methodName = request.method;
  if (methodName === "GET" || methodName === "HEAD") return request[getRequestCache]()[method]();
  const methodValidationError = validateDirectReadMethod(methodName);
  if (methodValidationError) return Promise.reject(methodValidationError);
  if (request[requestCache]) {
    if (methodName !== "TRACE") return request[requestCache][method]();
  }
  const alreadyUsedError = consumeBodyDirectOnce(request);
  if (alreadyUsedError) return alreadyUsedError;
  const raw = readRawBodyIfAvailable(request);
  if (raw) {
    const result = Promise.resolve(fromBuffer(raw, request));
    request[bodyBufferKey] = void 0;
    return result;
  }
  return readBodyDirect(request).then((buf) => {
    const result = fromBuffer(buf, request);
    request[bodyBufferKey] = void 0;
    return result;
  });
};
var readRawBodyIfAvailable = (request) => {
  const incoming = request[incomingKey];
  if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) return incoming.rawBody;
};
var normalizeAbortError = (request, incoming) => {
  if (incoming.errored) return incoming.errored;
  const reason = request[abortReasonKey];
  if (reason !== void 0) return reason instanceof Error ? reason : new Error(String(reason));
  return /* @__PURE__ */ new Error("Client connection prematurely closed.");
};
var readBodyDirect = (request) => {
  if (request[bodyBufferKey]) return Promise.resolve(request[bodyBufferKey]);
  if (request[bodyReadPromiseKey]) return request[bodyReadPromiseKey];
  const incoming = request[incomingKey];
  if (incoming.readableDidRead) return rejectBodyUnusable();
  const buffered = readBodyBufferedBeforeDisconnect(incoming);
  if (buffered !== void 0) {
    if (buffered instanceof Error) return Promise.reject(buffered);
    request[bodyBufferKey] = buffered;
    return Promise.resolve(buffered);
  }
  const promise = new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const finish = (callback) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const recoverCompleteBodyAfterDisconnect = (error) => {
      const streamError = incoming.errored ?? error;
      if (!isRecoverableDisconnectedIncoming(incoming) || streamError && streamError.code !== "ECONNRESET") return false;
      finish(() => {
        const recovered = readBodyBufferedBeforeDisconnect(incoming, chunks);
        if (recovered instanceof Error) reject(recovered);
        else if (recovered === void 0) reject(error ?? normalizeAbortError(request, incoming));
        else {
          request[bodyBufferKey] = recovered;
          resolve(recovered);
        }
      });
      return true;
    };
    const onData = (chunk) => {
      chunks.push(toBufferChunk(chunk, incoming.readableEncoding));
    };
    const onEnd = () => {
      finish(() => {
        const buffer = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
        request[bodyBufferKey] = buffer;
        resolve(buffer);
      });
    };
    const onError = (error) => {
      if (recoverCompleteBodyAfterDisconnect(error)) return;
      finish(() => {
        reject(error);
      });
    };
    const onClose = () => {
      if (incoming.readableEnded) {
        onEnd();
        return;
      }
      if (recoverCompleteBodyAfterDisconnect()) return;
      finish(() => {
        reject(normalizeAbortError(request, incoming));
      });
    };
    const cleanup = () => {
      incoming.off("data", onData);
      incoming.off("end", onEnd);
      incoming.off("error", onError);
      incoming.off("close", onClose);
      request[bodyReadPromiseKey] = void 0;
    };
    incoming.on("data", onData);
    incoming.on("end", onEnd);
    incoming.on("error", onError);
    incoming.on("close", onClose);
    queueMicrotask(() => {
      if (settled) return;
      if (incoming.readableEnded) onEnd();
      else if (incoming.errored) onError(incoming.errored);
      else if (incoming.destroyed) onClose();
    });
  });
  request[bodyReadPromiseKey] = promise;
  return promise;
};
var requestPrototype = {
  get method() {
    return this[methodKey];
  },
  get url() {
    return this[urlKey];
  },
  get headers() {
    return this[headersKey] ||= newHeadersFromIncoming(this[incomingKey]);
  },
  [abortRequest](reason) {
    if (this[abortReasonKey] === void 0) this[abortReasonKey] = reason;
    for (const key2 of [abortControllerKey, signalControllerKey]) {
      const abortController = this[key2];
      if (abortController && !abortController.signal.aborted) abortController.abort(reason);
    }
  },
  [getAbortController]() {
    this[abortControllerKey] ||= new AbortController();
    if (this[abortReasonKey] !== void 0 && !this[abortControllerKey].signal.aborted) this[abortControllerKey].abort(this[abortReasonKey]);
    return this[abortControllerKey];
  },
  [getRequestCache]() {
    const abortController = this[getAbortController]();
    if (this[requestCache]) return this[requestCache];
    const method = this.method;
    if (this[bodyConsumedDirectlyKey] && !(method === "GET" || method === "HEAD")) {
      this[bodyBufferKey] = void 0;
      const init = {
        method: method === "TRACE" ? "GET" : method,
        headers: this.headers,
        signal: abortController.signal
      };
      if (method !== "TRACE") {
        init.body = new ReadableStream({ start(c) {
          c.close();
        } });
        init.duplex = "half";
      }
      const req = new Request$1(this[urlKey], init);
      if (method === "TRACE") Object.defineProperty(req, "method", { get() {
        return "TRACE";
      } });
      return this[requestCache] = req;
    }
    return this[requestCache] = newRequestFromIncoming(this.method, this[urlKey], this.headers, this[incomingKey], abortController);
  },
  get body() {
    if (!this[bodyConsumedDirectlyKey]) return this[getRequestCache]().body;
    const request = this[getRequestCache]();
    if (!this[bodyLockReaderKey] && request.body) this[bodyLockReaderKey] = request.body.getReader();
    return request.body;
  },
  get bodyUsed() {
    if (this[bodyConsumedDirectlyKey]) return true;
    if (this[requestCache]) return this[requestCache].bodyUsed;
    return false;
  }
};
Object.defineProperty(requestPrototype, "signal", { get() {
  const abortController = this[signalControllerKey] ||= new AbortController();
  if (this[abortReasonKey] !== void 0 && !abortController.signal.aborted) abortController.abort(this[abortReasonKey]);
  return abortController.signal;
} });
[
  "cache",
  "credentials",
  "destination",
  "duplex",
  "integrity",
  "mode",
  "redirect",
  "referrer",
  "referrerPolicy",
  "keepalive"
].forEach((k) => {
  Object.defineProperty(requestPrototype, k, { get() {
    return this[getRequestCache]()[k];
  } });
});
["clone", "formData"].forEach((k) => {
  Object.defineProperty(requestPrototype, k, { value: function() {
    if (this[bodyConsumedDirectlyKey]) {
      if (k === "clone") throw newBodyUnusableError();
      return rejectBodyUnusable();
    }
    return this[getRequestCache]()[k]();
  } });
});
Object.defineProperty(requestPrototype, "text", { value: function() {
  return readBodyWithFastPath(this, "text", (buf) => textDecoder.decode(buf));
} });
Object.defineProperty(requestPrototype, "arrayBuffer", { value: function() {
  return readBodyWithFastPath(this, "arrayBuffer", (buf) => toArrayBuffer(buf));
} });
Object.defineProperty(requestPrototype, "blob", { value: function() {
  return readBodyWithFastPath(this, "blob", (buf, request) => {
    const type = contentType(request);
    const init = type ? { headers: { "content-type": type } } : void 0;
    return new Response(buf, init).blob();
  });
} });
Object.defineProperty(requestPrototype, "bytes", { value: function() {
  return this.arrayBuffer().then((buf) => new Uint8Array(buf));
} });
Object.defineProperty(requestPrototype, "json", { value: function() {
  if (this[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  return this.text().then(JSON.parse);
} });
Object.defineProperty(requestPrototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Request (lightweight) ${inspectFn({
    method: this.method,
    url: this.url,
    headers: this.headers,
    nativeRequest: this[requestCache]
  }, {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(requestPrototype, Request$1.prototype);
var newRequest = (incoming, defaultHostname) => {
  const req = Object.create(requestPrototype);
  req[incomingKey] = incoming;
  req[methodKey] = normalizeIncomingMethod(incoming.method);
  const incomingUrl = incoming.url || "";
  if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
    if (incoming instanceof Http2ServerRequest) throw new RequestError("Absolute URL for :path is not allowed in HTTP/2");
    try {
      validateRequestTarget(incomingUrl);
      req[urlKey] = new URL(incomingUrl).href;
    } catch (e) {
      throw new RequestError("Invalid absolute URL", { cause: e });
    }
    return req;
  }
  const host = (incoming instanceof Http2ServerRequest ? incoming.authority : incoming.headers.host) || defaultHostname;
  if (!host) throw new RequestError("Missing host header");
  let scheme;
  if (incoming instanceof Http2ServerRequest) {
    scheme = incoming.scheme;
    if (!(scheme === "http" || scheme === "https")) throw new RequestError("Unsupported scheme");
  } else scheme = incoming.socket && incoming.socket.encrypted ? "https" : "http";
  try {
    req[urlKey] = buildUrl(scheme, host, incomingUrl);
  } catch (e) {
    if (e instanceof RequestError) throw e;
    else throw new RequestError("Invalid URL", { cause: e });
  }
  return req;
};
var defaultContentType = "text/plain; charset=UTF-8";
var responseCache = /* @__PURE__ */ Symbol("responseCache");
var getResponseCache = /* @__PURE__ */ Symbol("getResponseCache");
var cacheKey = /* @__PURE__ */ Symbol("cache");
var GlobalResponse = global.Response;
var Response$1 = class Response$12 {
  #body;
  #init;
  static [Symbol.hasInstance](instance) {
    if (this === Response$12) return instance instanceof GlobalResponse || Function.prototype[Symbol.hasInstance].call(this, instance);
    return Function.prototype[Symbol.hasInstance].call(this, instance);
  }
  [getResponseCache]() {
    const cache = this[cacheKey];
    const liveHeaders = cache && cache[2] instanceof Headers ? cache[2] : void 0;
    delete this[cacheKey];
    return this[responseCache] ||= new GlobalResponse(this.#body, liveHeaders ? {
      status: this.#init?.status,
      statusText: this.#init?.statusText,
      headers: liveHeaders
    } : this.#init);
  }
  constructor(body, init) {
    let headers;
    this.#body = body;
    if (init instanceof GlobalResponse) {
      const cachedGlobalResponse = init[responseCache];
      if (cachedGlobalResponse) {
        this.#init = cachedGlobalResponse;
        this[getResponseCache]();
        return;
      }
      this.#init = #init in init ? init.#init : init;
      headers = new Headers(init.headers);
    } else this.#init = init;
    if (body == null || typeof body === "string" || typeof body?.getReader !== "undefined" || body instanceof Blob && !body.type || body instanceof Uint8Array) this[cacheKey] = [
      init?.status || 200,
      body ?? null,
      headers || init?.headers
    ];
  }
  get headers() {
    const cache = this[cacheKey];
    if (cache) {
      if (!(cache[2] instanceof Headers)) cache[2] = new Headers(cache[2] || (cache[1] === null ? void 0 : { "content-type": defaultContentType }));
      return cache[2];
    }
    return this[getResponseCache]().headers;
  }
  get status() {
    return this[cacheKey]?.[0] ?? this[getResponseCache]().status;
  }
  get ok() {
    const status = this.status;
    return status >= 200 && status < 300;
  }
};
[
  "body",
  "bodyUsed",
  "redirected",
  "statusText",
  "trailers",
  "type",
  "url"
].forEach((k) => {
  Object.defineProperty(Response$1.prototype, k, { get() {
    return this[getResponseCache]()[k];
  } });
});
[
  "arrayBuffer",
  "blob",
  "bytes",
  "clone",
  "formData",
  "json",
  "text"
].forEach((k) => {
  Object.defineProperty(Response$1.prototype, k, { value: function() {
    return this[getResponseCache]()[k]();
  } });
});
Object.defineProperty(Response$1.prototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Response (lightweight) ${inspectFn({
    status: this.status,
    headers: this.headers,
    ok: this.ok,
    nativeResponse: this[responseCache]
  }, {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(Response$1, GlobalResponse);
Object.setPrototypeOf(Response$1.prototype, GlobalResponse.prototype);
var validRedirectUrl = /^https?:\/\/[!#-;=?-[\]_a-z~A-Z]+$/;
var parseRedirectUrl = (url) => {
  if (url instanceof URL) return url.href;
  if (validRedirectUrl.test(url)) return url;
  return new URL(url).href;
};
var validRedirectStatuses = /* @__PURE__ */ new Set([
  301,
  302,
  303,
  307,
  308
]);
Object.defineProperty(Response$1, "redirect", {
  value: function redirect(url, status = 302) {
    if (!validRedirectStatuses.has(status)) throw new RangeError("Invalid status code");
    return new Response$1(null, {
      status,
      headers: { location: parseRedirectUrl(url) }
    });
  },
  writable: true,
  configurable: true
});
Object.defineProperty(Response$1, "json", {
  value: function json(data, init) {
    const body = JSON.stringify(data);
    if (body === void 0) throw new TypeError("The data is not JSON serializable");
    const initHeaders = init?.headers;
    let headers;
    if (initHeaders) {
      headers = new Headers(initHeaders);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
    } else headers = { "content-type": "application/json" };
    return new Response$1(body, {
      status: init?.status ?? 200,
      statusText: init?.statusText,
      headers
    });
  },
  writable: true,
  configurable: true
});
async function readWithoutBlocking(readPromise) {
  return Promise.race([readPromise, Promise.resolve().then(() => Promise.resolve(void 0))]);
}
function writeFromReadableStreamDefaultReader(reader, writable, currentReadPromise) {
  const cancel = (error) => {
    reader.cancel(error).catch(() => {
    });
  };
  const stream = writable.stream;
  if (writable.destroyed || stream?.closed || stream?.destroyed) {
    cancel();
    return reader.closed;
  }
  writable.on("close", cancel);
  writable.on("error", cancel);
  (currentReadPromise ?? reader.read()).then(flow, handleStreamError);
  return reader.closed.finally(() => {
    writable.off("close", cancel);
    writable.off("error", cancel);
  });
  function handleStreamError(error) {
    if (error) writable.destroy(error);
  }
  function onDrain() {
    reader.read().then(flow, handleStreamError);
  }
  function flow({ done, value }) {
    try {
      if (done) writable.end();
      else if (!writable.write(value)) writable.once("drain", onDrain);
      else reader.read().then(flow, handleStreamError);
    } catch (e) {
      handleStreamError(e);
    }
  }
}
function writeFromReadableStream(stream, writable) {
  if (stream.locked) throw new TypeError("ReadableStream is locked.");
  else if (writable.destroyed) {
    stream.cancel().catch(() => {
    });
    return;
  }
  return writeFromReadableStreamDefaultReader(stream.getReader(), writable);
}
var buildOutgoingHttpHeaders = (headers, defaultContentType2) => {
  const res = {};
  if (!(headers instanceof Headers)) headers = new Headers(headers ?? void 0);
  if (headers.has("set-cookie")) {
    const cookies = [];
    for (const [k, v] of headers) if (k === "set-cookie") cookies.push(v);
    else res[k] = v;
    if (cookies.length > 0) res["set-cookie"] = cookies;
  } else for (const [k, v] of headers) res[k] = v;
  if (defaultContentType2) res["content-type"] ??= defaultContentType2;
  return res;
};
var outgoingEnded = /* @__PURE__ */ Symbol("outgoingEnded");
var incomingDraining = /* @__PURE__ */ Symbol("incomingDraining");
var DRAIN_TIMEOUT_MS = 500;
var MAX_DRAIN_BYTES = 64 * 1024 * 1024;
var drainIncoming = (incoming) => {
  const incomingWithDrainState = incoming;
  if (incoming.destroyed || incomingWithDrainState[incomingDraining]) return;
  incomingWithDrainState[incomingDraining] = true;
  if (incoming instanceof Http2ServerRequest) {
    try {
      incoming.stream?.close?.(constants.NGHTTP2_NO_ERROR);
    } catch {
    }
    return;
  }
  let bytesRead = 0;
  const cleanup = () => {
    clearTimeout(timer);
    incoming.off("data", onData);
    incoming.off("end", cleanup);
    incoming.off("error", cleanup);
  };
  const forceClose = () => {
    cleanup();
    const socket = incoming.socket;
    if (socket && !socket.destroyed) {
      if (typeof socket.destroySoon === "function") socket.destroySoon();
      else if (typeof socket.destroy === "function") socket.destroy();
    }
  };
  const timer = setTimeout(forceClose, DRAIN_TIMEOUT_MS);
  timer.unref?.();
  const onData = (chunk) => {
    bytesRead += chunk.length;
    if (bytesRead > MAX_DRAIN_BYTES) forceClose();
  };
  incoming.on("data", onData);
  incoming.on("end", cleanup);
  incoming.on("error", cleanup);
  incoming.resume();
};
var makeCloseHandler = (req, incoming, outgoing, needsBodyCleanup) => () => {
  if (incoming.errored) {
    recordBodyBufferedBeforeDisconnect(incoming);
    req[abortRequest](incoming.errored.toString());
  } else if (!outgoing.writableFinished || incoming instanceof Http2ServerRequest && incoming.aborted) {
    recordBodyBufferedBeforeDisconnect(incoming);
    req[abortRequest]("Client connection prematurely closed.");
  }
  if (needsBodyCleanup && !incoming.readableEnded) setTimeout(() => {
    if (!incoming.readableEnded) setTimeout(() => {
      drainIncoming(incoming);
    });
  });
};
var isImmediateCacheableResponse = (res) => {
  if (!(cacheKey in res)) return false;
  const body = res[cacheKey][1];
  return body === null || typeof body === "string" || body instanceof Uint8Array;
};
var handleRequestError = () => new Response(null, { status: 400 });
var handleFetchError = (e) => new Response(null, { status: e instanceof Error && (e.name === "TimeoutError" || e.constructor.name === "TimeoutError") ? 504 : 500 });
var handleResponseError = (e, outgoing) => {
  const err = e instanceof Error ? e : new Error("unknown error", { cause: e });
  if (err.code === "ERR_STREAM_PREMATURE_CLOSE") console.info("The user aborted a request.");
  else {
    console.error(e);
    if (!outgoing.headersSent) {
      if (outgoing instanceof ServerResponse) outgoing._contentLength = null;
      outgoing.writeHead(500, { "Content-Type": "text/plain" });
      outgoing.end("Internal Server Error");
    }
    outgoing.destroy(err);
  }
};
var flushHeaders = (outgoing) => {
  if ("flushHeaders" in outgoing && outgoing.writable) outgoing.flushHeaders();
};
var trySetContentLength = (outgoing, status, length) => {
  const http1 = outgoing;
  if (http1._contentLength === null && http1._hasBody && http1.useChunkedEncodingByDefault && !http1._removedContLen && status >= 200 && status !== 204 && status !== 304 && !outgoing.hasHeader("content-length") && !outgoing.hasHeader("transfer-encoding") && !outgoing.hasHeader("trailer")) {
    http1._contentLength = length;
    return true;
  }
  return false;
};
var writeDefaultHeaders = (outgoing, status, length) => {
  if (trySetContentLength(outgoing, status, length)) outgoing.writeHead(status, { "Content-Type": defaultContentType });
  else outgoing.writeHead(status, {
    "Content-Type": defaultContentType,
    "Content-Length": length
  });
};
var responseViaCache = async (res, outgoing) => {
  let [status, body, header] = res[cacheKey];
  if (!header) {
    if (body === null) {
      outgoing.writeHead(status);
      outgoing.end();
    } else if (typeof body === "string") {
      writeDefaultHeaders(outgoing, status, Buffer.byteLength(body));
      outgoing.end(body);
    } else if (body instanceof Uint8Array) {
      writeDefaultHeaders(outgoing, status, body.byteLength);
      outgoing.end(body);
    } else if (body instanceof Blob) {
      writeDefaultHeaders(outgoing, status, body.size);
      outgoing.end(new Uint8Array(await body.arrayBuffer()));
    } else {
      outgoing.writeHead(status, { "Content-Type": defaultContentType });
      flushHeaders(outgoing);
      await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
    }
    outgoing[outgoingEnded]?.();
    return;
  }
  let hasContentLength = false;
  let plainHeaders = false;
  let canAutoLength = true;
  if (header instanceof Headers) {
    hasContentLength = header.has("content-length");
    header = buildOutgoingHttpHeaders(header, body === null ? void 0 : defaultContentType);
  } else if (Array.isArray(header)) {
    const headerObj = new Headers(header);
    hasContentLength = headerObj.has("content-length");
    header = buildOutgoingHttpHeaders(headerObj, body === null ? void 0 : defaultContentType);
  } else {
    plainHeaders = true;
    for (const key2 in header) {
      if (key2.length === 14 && key2.toLowerCase() === "content-length") {
        hasContentLength = true;
        break;
      }
      if (key2.length === 17 && key2.toLowerCase() === "transfer-encoding" || key2.length === 7 && key2.toLowerCase() === "trailer") canAutoLength = false;
    }
  }
  if (!hasContentLength) {
    let length;
    if (typeof body === "string") length = Buffer.byteLength(body);
    else if (body instanceof Uint8Array) length = body.byteLength;
    else if (body instanceof Blob) length = body.size;
    if (length !== void 0 && (!plainHeaders || !canAutoLength || !trySetContentLength(outgoing, status, length))) {
      if (plainHeaders) header = { ...header };
      header["Content-Length"] = length;
    }
  }
  outgoing.writeHead(status, header);
  if (body == null) outgoing.end();
  else if (typeof body === "string" || body instanceof Uint8Array) outgoing.end(body);
  else if (body instanceof Blob) outgoing.end(new Uint8Array(await body.arrayBuffer()));
  else {
    flushHeaders(outgoing);
    await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
  }
  outgoing[outgoingEnded]?.();
};
var isPromise = (res) => typeof res.then === "function";
var responseViaResponseObject = async (res, outgoing, options = {}) => {
  if (isPromise(res)) if (options.errorHandler) try {
    res = await res;
  } catch (err) {
    const errRes = await options.errorHandler(err);
    if (!errRes) return;
    res = errRes;
  }
  else res = await res.catch(handleFetchError);
  if (cacheKey in res) return responseViaCache(res, outgoing);
  const resHeaderRecord = buildOutgoingHttpHeaders(res.headers, res.body === null ? void 0 : defaultContentType);
  if (res.body) {
    const reader = res.body.getReader();
    const values = [];
    let done = false;
    let currentReadPromise = void 0;
    if (resHeaderRecord["transfer-encoding"] !== "chunked") {
      let maxReadCount = 2;
      for (let i = 0; i < maxReadCount; i++) {
        currentReadPromise ||= reader.read();
        const chunk = await readWithoutBlocking(currentReadPromise);
        if (!chunk) {
          if (i === 1) {
            await new Promise((resolve) => setTimeout(resolve));
            maxReadCount = 3;
            continue;
          }
          break;
        }
        currentReadPromise = void 0;
        if (chunk.value) values.push(chunk.value);
        if (chunk.done) {
          done = true;
          break;
        }
      }
      if (done && !("content-length" in resHeaderRecord)) resHeaderRecord["content-length"] = values.reduce((acc, value) => acc + value.length, 0);
    }
    outgoing.writeHead(res.status, resHeaderRecord);
    values.forEach((value) => {
      outgoing.write(value);
    });
    if (done) outgoing.end();
    else {
      if (values.length === 0) flushHeaders(outgoing);
      await writeFromReadableStreamDefaultReader(reader, outgoing, currentReadPromise);
    }
  } else if (resHeaderRecord[X_ALREADY_SENT]) ;
  else {
    outgoing.writeHead(res.status, resHeaderRecord);
    outgoing.end();
  }
  outgoing[outgoingEnded]?.();
};
var getRequestListener = (fetchCallback, options = {}) => {
  const autoCleanupIncoming = options.autoCleanupIncoming ?? true;
  if (options.overrideGlobalObjects !== false && global.Request !== Request$1) {
    Object.defineProperty(global, "Request", { value: Request$1 });
    Object.defineProperty(global, "Response", { value: Response$1 });
  }
  return async (incoming, outgoing) => {
    let res, req;
    let needsBodyCleanup = false;
    let closeHandlerAttached = false;
    const ensureCloseHandler = () => {
      if (!req || closeHandlerAttached) return;
      closeHandlerAttached = true;
      outgoing.on("close", makeCloseHandler(req, incoming, outgoing, needsBodyCleanup));
    };
    try {
      req = newRequest(incoming, options.hostname);
      needsBodyCleanup = autoCleanupIncoming && !(incoming.method === "GET" || incoming.method === "HEAD");
      if (needsBodyCleanup) {
        incoming[wrapBodyStream] = true;
        if (incoming instanceof Http2ServerRequest) outgoing[outgoingEnded] = () => {
          if (!incoming.readableEnded) setTimeout(() => {
            if (!incoming.readableEnded) setTimeout(() => {
              incoming.destroy();
              outgoing.destroy();
            });
          });
        };
      }
      res = fetchCallback(req, {
        incoming,
        outgoing
      });
      if (!isPromise(res) && isImmediateCacheableResponse(res)) {
        if (needsBodyCleanup && !incoming.readableEnded) outgoing.once("finish", () => {
          if (!incoming.readableEnded) drainIncoming(incoming);
        });
        return await responseViaCache(res, outgoing);
      }
      ensureCloseHandler();
    } catch (e) {
      if (!res) if (options.errorHandler) {
        ensureCloseHandler();
        res = await options.errorHandler(req ? e : toRequestError(e));
        if (!res) return;
      } else if (!req) res = handleRequestError();
      else res = handleFetchError(e);
      else return handleResponseError(e, outgoing);
    }
    try {
      return await responseViaResponseObject(res, outgoing, options);
    } catch (e) {
      return handleResponseError(e, outgoing);
    }
  };
};
createRequire(import.meta.url);
var lookOf = (c) => {
  const entry = c.styles?.tableLook;
  return entry && typeof entry === "object" && "value" in entry ? entry.value : entry;
};
function packTableLook(components) {
  if (!components.some((c) => /^Shad[A-Z]/.test(c.type ?? "")))
    return { components, warnings: [] };
  const warnings = [];
  const out = components.map((c) => {
    if (c.type !== "Table" || lookOf(c) !== void 0)
      return c;
    warnings.push(`Table "${c.name ?? "Table"}" sits among ToolJet UI 2.0 widgets; it now draws in the UI 2.0 look (styles.tableLook "shadcn").`);
    return { ...c, styles: { ...c.styles ?? {}, tableLook: { value: "shadcn" } } };
  });
  return { components: out, warnings };
}
var BOX_PADDING_PX = 2;
var BORDER_PX = 1;
var CARD_HEADER_PX = { title: 48, withDescription: 70 };
var DEFAULT_GAP = 12;
var DEFAULT_PADDING = 12;
var CANVAS_PX = { narrow: 1100, wide: 1600 };
var GRID_COLUMNS = 43;
var DIALOG_TYPES = /* @__PURE__ */ new Set(["ShadDialog", "ModalV2", "Modal"]);
var valueOf = (entry) => entry && typeof entry === "object" && !Array.isArray(entry) && "value" in entry ? entry.value : entry;
var text = (entry) => {
  const v = valueOf(entry);
  return typeof v === "string" ? v.trim() : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
};
var prop = (c, key2) => text(c.properties && typeof c.properties === "object" ? c.properties[key2] : void 0);
var style = (c, key2) => text(c.styles && typeof c.styles === "object" ? c.styles[key2] : void 0);
var bool = (raw, fallback) => {
  const bare = raw.replace(/[{}\s]/g, "").toLowerCase();
  return bare === "true" ? true : bare === "false" ? false : fallback;
};
var num = (raw, fallback) => {
  const n = Number(raw.replace(/[{}\s]/g, "").replace(/px$/, ""));
  return raw === "" || !Number.isFinite(n) ? fallback : n;
};
var refOf = (c) => c.clientRef ?? c.name;
var rectsOf = (c) => [c.layout, c.layouts?.desktop].filter((r, i, all) => !!r && typeof r.height === "number" && all.indexOf(r) === i);
var heightOf = (c) => Number((c.layouts?.desktop ?? c.layout)?.height ?? NaN);
var setHeight = (c, height) => rectsOf(c).forEach((r) => r.height = height);
function moveBelow(components, box, was, now) {
  const placeOf = (c) => `${c.parentRef ?? c.parent ?? ""}|${c.slotName ?? ""}`;
  const top = (box.layouts?.desktop ?? box.layout)?.top;
  if (typeof top !== "number" || now === was)
    return 0;
  const oldBottom = top + was;
  let moved = 0;
  for (const other of components) {
    if (!other || other === box || placeOf(other) !== placeOf(box) || DIALOG_TYPES.has(other.type))
      continue;
    const otherRects = [other.layout, other.layouts?.desktop].filter((r, i, all) => !!r && typeof r.top === "number" && all.indexOf(r) === i);
    if (!otherRects.length || otherRects[0].top < oldBottom - 1)
      continue;
    otherRects.forEach((r) => r.top = r.top + now - was);
    moved += 1;
  }
  return moved;
}
function fitFlexHeights(components, warnings) {
  const fitted = /* @__PURE__ */ new Set();
  const byRef = /* @__PURE__ */ new Map();
  for (const c of components)
    if (c && refOf(c))
      byRef.set(refOf(c), c);
  const childrenOf = (ref) => components.filter((c) => c && c.parentRef === ref && !c.slotName);
  const depth = (c) => {
    let d = 0;
    for (let p = c.parentRef; p && d < 20; p = byRef.get(p)?.parentRef)
      d += 1;
    return d;
  };
  const isCard = (c) => c.type === "FlexContainer" && prop(c, "cardStyle") === "shadcnCard";
  const directionOf = (c) => prop(c, "direction") || "row";
  const layoutV2 = (c) => prop(c, "layoutVersion") === "" || num(prop(c, "layoutVersion"), 2) >= 2;
  const inFlow = (c) => !DIALOG_TYPES.has(c.type) && bool(prop(c, "visibility"), true);
  const boxes = components.filter((c) => c && c.type === "FlexContainer").sort((a, b) => depth(b) - depth(a));
  const original = new Map(boxes.map((c) => [c, heightOf(c)]));
  const notes = [];
  for (const box of boxes) {
    const rects = rectsOf(box);
    const ref = refOf(box);
    if (!rects.length || !ref)
      continue;
    const inner = childrenOf(ref).filter(inFlow);
    if (!inner.length || inner.some((c) => !Number.isFinite(heightOf(c))))
      continue;
    const row = directionOf(box) === "row";
    const card = isCard(box);
    const fitsContent = layoutV2(box) && (card || row);
    if (!fitsContent && !bool(prop(box, "dynamicHeight"), true))
      continue;
    const gap = num(prop(box, "gap"), DEFAULT_GAP);
    const padding = num(prop(box, "padding"), DEFAULT_PADDING);
    let lines;
    if (!row) {
      lines = inner.map((c) => [c]);
    } else {
      const lineWidth = (c) => {
        const r = c.layouts?.desktop ?? c.layout;
        if (r?.fillWidth === false && typeof r.widthPx === "number")
          return r.widthPx;
        return typeof r?.minWidthPx === "number" ? r.minWidthPx : 0;
      };
      const widths = inner.map(lineWidth);
      const wraps = bool(prop(box, "flexWrap"), true);
      if (!wraps || widths.every((w) => w === 0)) {
        lines = [inner];
      } else {
        const pageLevel = !box.parentRef && !box.parent;
        if (!pageLevel)
          continue;
        const pack = (canvasPx) => {
          const available = (rects[0].width ?? GRID_COLUMNS) / GRID_COLUMNS * canvasPx - padding * 2;
          const packed = [];
          let used = 0;
          inner.forEach((c, i) => {
            const w = Math.min(widths[i], available);
            const current = packed[packed.length - 1];
            if (!current || used + gap + w > available) {
              packed.push([c]);
              used = w;
            } else {
              current.push(c);
              used += gap + w;
            }
          });
          return packed;
        };
        const narrow = pack(CANVAS_PX.narrow);
        const wide = pack(CANVAS_PX.wide);
        if (narrow.length !== wide.length || narrow.some((line, i) => line.length !== wide[i].length))
          continue;
        lines = narrow;
      }
      const stretches = prop(box, "alignItems") === "stretch" || bool(prop(box, "equalHeights"), true);
      if (stretches) {
        for (const line of lines) {
          if (line.length < 2)
            continue;
          const tallest = Math.max(...line.map(heightOf));
          for (const c of line)
            if (isCard(c) && heightOf(c) < tallest)
              setHeight(c, tallest);
          if (bool(prop(box, "equalHeights"), true)) {
            for (const c of line) {
              if (c.type === "ShadStat" && bool(prop(c, "card"), true) && bool(prop(c, "dynamicHeight"), true) && heightOf(c) < tallest) {
                setHeight(c, tallest);
              }
            }
          }
        }
      }
    }
    const content = lines.reduce((sum, line) => sum + Math.max(...line.map(heightOf)), 0) + gap * (lines.length - 1);
    const title = prop(box, "cardTitle");
    const extra = prop(box, "cardExtra");
    const header = card && (title || extra) ? extra ? CARD_HEADER_PX.withDescription : CARD_HEADER_PX.title : 0;
    const boxPadding = style(box, "padding") === "none" ? 0 : BOX_PADDING_PX;
    const needed = Math.ceil(content + padding * 2 + boxPadding * 2 + BORDER_PX * 2 + header);
    const was = heightOf(box);
    const target = fitsContent ? needed : Math.max(needed, was);
    if (target === was)
      continue;
    setHeight(box, target);
    fitted.add(box);
    const parent = box.parentRef ? byRef.get(box.parentRef) : void 0;
    const moved = parent?.type === "FlexContainer" ? 0 : moveBelow(components, box, was, target);
    notes.push({ box, kind: card ? "Card" : row ? "Row" : "Container", moved });
  }
  for (const { box, kind, moved } of notes) {
    const was = original.get(box);
    const now = heightOf(box);
    if (now === was) {
      fitted.delete(box);
      continue;
    }
    const shifted = moved ? ` (${moved} component${moved > 1 ? "s" : ""} below it moved ${now < was ? "up" : "down"} ${Math.abs(now - was)}px)` : "";
    warnings.push(now < was ? `${kind} "${box.name}" was ${was}px tall; it is now ${now}px, the height the app draws it at, so the editor shows no empty band under it${shifted}.` : `${kind} "${box.name}" was ${was}px tall; it is now ${now}px, the height the app draws it at, so the editor does not cut its content off${shifted}.`);
  }
  return fitted;
}
var BOX = 4;
var CHAR_EM = 0.45;
function wrappedLines(text3, widthPx, fontPx) {
  const charPx = fontPx * CHAR_EM;
  const width = Math.max(widthPx, charPx * 4);
  let total = 0;
  for (const paragraph of text3.split("\n")) {
    let lines = 1;
    let used = 0;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const w = Math.min(word.length * charPx, width);
      const next = used === 0 ? w : used + charPx + w;
      if (next > width) {
        lines += 1;
        used = w;
      } else
        used = next;
    }
    total += lines;
  }
  return Math.max(1, total);
}
var TEXT_TONES = {
  paragraph: { font: 14, line: 28 },
  lead: { font: 20, line: 28 },
  muted: { font: 14, line: 20 },
  small: { font: 14, line: 14 },
  large: { font: 18, line: 28 }
};
var HEADING_LEVELS = {
  h1: { font: 36, line: 40 },
  h2: { font: 30, line: 36 },
  h3: { font: 24, line: 32 },
  h4: { font: 20, line: 28 }
};
var LABELLED_FIELDS = /* @__PURE__ */ new Set([
  "ShadInput",
  "ShadSelect",
  "ShadDatePicker",
  "ShadNumberInput",
  "ShadCurrencyInput",
  "ShadMultiselect",
  "ShadCombobox",
  "ShadPasswordInput",
  "ShadPhoneInput",
  "ShadTimePicker",
  "ShadDateTimePicker",
  "ShadTagsInput",
  "ShadOtpInput",
  "ShadColorPicker"
]);
var FIELD_BOX = 40;
var FIELD_LABEL = 22;
var FIELD_DESCRIPTION = 26;
var FIELD_LABEL_LINE = 14;
var literal = (raw) => raw === void 0 ? void 0 : raw.replace(/^\{\{\s*|\s*\}\}$/g, "").trim();
var isTrue = (raw, fallback) => {
  const v = literal(raw);
  return v === "true" ? true : v === "false" ? false : fallback;
};
var isNumber = (raw) => {
  const v = literal(raw);
  const n = v === void 0 || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : void 0;
};
var shown = (input, key2) => {
  const t = input.text(key2);
  return !!t && (t.bound || t.text.trim() !== "");
};
function drawnPackHeight(input) {
  const { type } = input;
  if (isTrue(input.attr("dynamicHeight"), true) === false)
    return void 0;
  const exact = (height) => ({ height: Math.round(height), exact: true });
  const estimate = (height) => ({ height: Math.round(height), exact: false });
  const inner = input.widthPx - BOX;
  if (type === "ShadText" || type === "ShadHeading") {
    const style2 = type === "ShadText" ? TEXT_TONES[input.attr("tone") ?? "paragraph"] ?? TEXT_TONES.paragraph : HEADING_LEVELS[input.attr("level") ?? "h2"] ?? HEADING_LEVELS.h2;
    const t = input.text("text");
    const lines = wrappedLines(t?.text ?? "", inner, style2.font);
    const height = lines * style2.line + BOX;
    return t?.bound ? estimate(height) : exact(height);
  }
  if (type === "ShadStat") {
    const size = input.attr("size") ?? "default";
    let height = size === "sm" ? 120 : size === "lg" ? 132 : 124;
    if (!isTrue(input.attr("card"), true))
      height -= 42;
    if (shown(input, "footnote"))
      height += 26;
    if (input.has("progress"))
      height += 16 + (shown(input, "progressLabel") ? 20 : 0);
    if (input.has("trendData"))
      height += 46;
    if (shown(input, "icon") && input.attr("iconPosition") === "top")
      height += 42;
    return exact(height);
  }
  if (LABELLED_FIELDS.has(type)) {
    const label2 = input.text("label");
    const labelLines = label2 && (label2.bound || label2.text.trim()) ? wrappedLines(label2.text, inner, 14) : 0;
    const height = FIELD_BOX + (labelLines ? FIELD_LABEL + (labelLines - 1) * FIELD_LABEL_LINE : 0) + (shown(input, "description") ? FIELD_DESCRIPTION : 0) + (type === "ShadTagsInput" ? 2 : 0);
    return label2?.bound ? estimate(height) : exact(height);
  }
  switch (type) {
    case "ShadSwitch":
    case "ShadCheckbox": {
      const label2 = input.text("label");
      const lines = label2 && (label2.bound || label2.text.trim()) ? wrappedLines(label2.text, inner - 24, 14) : 1;
      const row = type === "ShadSwitch" ? 24 : 20;
      const height = (lines > 1 ? lines * 20 : row) + (shown(input, "description") ? type === "ShadSwitch" ? 20 : 24 : 0);
      return lines > 1 || label2?.bound ? estimate(height) : exact(height);
    }
    case "ShadSlider":
      return exact(shown(input, "label") ? 46 : 24);
    case "ShadRating":
      return exact(shown(input, "label") ? 46 : 24);
    case "ShadToggleGroup":
      return exact(40);
    case "ShadTags": {
      const size = input.attr("size") ?? "default";
      return exact(size === "sm" ? 24 : size === "lg" ? 32 : 28);
    }
    case "ShadCircularProgress":
      return exact((isNumber(input.attr("size")) ?? 96) + BOX);
    case "ShadFileUpload":
      return exact(182);
    case "ShadRadioGroup": {
      const label2 = shown(input, "label");
      if (isTrue(input.attr("horizontal"), false))
        return exact(label2 ? 50 : 28);
      const options = input.count("options");
      return options === void 0 ? void 0 : exact((label2 ? 26 : 4) + 24 * options);
    }
    case "ShadAlert": {
      const description = input.text("description");
      const lines = description && (description.bound || description.text.trim()) ? wrappedLines(description.text, inner - 34, 14) : 0;
      const height = 34 + (shown(input, "title") ? 22 : 0) + lines * 20 + (shown(input, "actionLabel") ? 44 : 0);
      return description?.bound ? estimate(height) : exact(height);
    }
    case "ShadSteps": {
      if ((input.attr("orientation") ?? "horizontal") !== "vertical")
        return exact(64);
      const steps = input.count("steps");
      return steps === void 0 ? void 0 : exact(48 * steps + BOX);
    }
    case "ShadSummaryStrip": {
      const size = input.attr("size") ?? "default";
      const panel = (input.attr("appearance") ?? "panel") !== "plain";
      return exact((size === "sm" ? 78 : size === "lg" ? 102 : 90) - (panel ? 0 : 2));
    }
    case "ShadAccordion": {
      const open = input.count("defaultOpen");
      if (open !== void 0 ? open > 0 : input.has("defaultOpen"))
        return void 0;
      const items = input.count("items");
      return items === void 0 || items === 0 ? void 0 : exact(53 * items + BOX);
    }
    case "ShadKeyValue": {
      const n = input.count("data");
      if (!n)
        return void 0;
      const columns = Math.max(1, isNumber(input.attr("columns")) ?? 1);
      return estimateOrExact(input, "data", 41 * Math.ceil(n / columns) + (isTrue(input.attr("dividers"), true) ? 3 : 0));
    }
    case "ShadRecordList": {
      const n = input.count("data");
      if (!n)
        return void 0;
      const density = input.attr("density") ?? "default";
      const avatar = isTrue(input.attr("showAvatar"), true);
      const meta = shown(input, "metaFields");
      const row = density === "compact" ? 45 : density === "comfortable" ? avatar ? 73 : 57 : avatar ? 61 + (meta ? 2 : 0) : 45;
      const chrome = (input.attr("listStyle") ?? "card") === "plain" ? 3 : 5;
      return estimateOrExact(input, "data", n * row + chrome);
    }
    case "ShadProgressList": {
      const n = input.count("data");
      if (!n)
        return void 0;
      const bar = input.attr("barSize") ?? "default";
      const target = input.attr("targetField");
      const row = 59.4 + (target && input.itemsHave("data", target) ? 1 : 0) + (bar === "thick" ? 4 : bar === "thin" ? -2 : 0);
      const chrome = (input.attr("listStyle") ?? "card") === "plain" ? 3 : 13.6;
      return estimateOrExact(input, "data", n * row + chrome);
    }
    case "ShadTimeline": {
      const n = input.count("items");
      if (!n)
        return void 0;
      const compact = input.attr("density") === "compact";
      const item = (compact ? 32 : 44) + (input.itemsHave("items", "description") ? 22 : 0) + (!compact && input.attr("timePosition") === "top" ? 22 : 0);
      return estimateOrExact(input, "items", n * item - (compact ? 8 : 20));
    }
    case "ShadTable": {
      const n = input.count("data");
      if (!n)
        return void 0;
      const cell = input.attr("cellSize") ?? "regular";
      const row = cell === "condensed" ? 36 : cell === "spacious" ? 52 : 44;
      const paged = isTrue(input.attr("enablePagination"), true) && !isTrue(input.attr("serverSidePagination"), false);
      const perPage = Math.max(1, isNumber(input.attr("rowsPerPage")) ?? 10);
      const rows = paged ? Math.min(n, perPage) : n;
      return estimateOrExact(input, "data", 122 + rows * row + (paged && n > perPage ? 16 : 0));
    }
    case "ShadCardGrid": {
      const n = input.count("data");
      if (!n)
        return void 0;
      const gap = 12;
      const columns = (input.attr("layout") ?? "stacked") === "row" ? 1 : Math.max(1, isNumber(input.attr("columns")) ?? 3);
      const min = isNumber(input.attr("minCardWidth")) ?? 240;
      const perRow = Math.max(1, Math.min(columns, Math.floor((input.widthPx + gap) / (min + gap))));
      const cardWidth = (input.widthPx - gap * (perRow - 1)) / perRow;
      const image = isTrue(input.attr("showImage"), true) && shown(input, "imageField");
      const aspect = { "16/9": 9 / 16, "4/3": 3 / 4, "1/1": 1 }[input.attr("imageAspect") ?? "16/9"] ?? 9 / 16;
      const card = 89 + (image ? cardWidth * aspect : 0);
      const rows = Math.ceil(n / perRow);
      return estimate(rows * card + gap * (rows - 1));
    }
    case "ShadImage": {
      const ratio = input.attr("aspectRatio");
      const m = ratio ? /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(ratio) : null;
      return m ? estimate(input.widthPx * Number(m[2]) / Number(m[1])) : void 0;
    }
    default:
      return void 0;
  }
}
function estimateOrExact(input, key2, height) {
  const source = input.attr(key2) ?? "";
  return { height: Math.round(height), exact: /^\s*(\{\{\s*)?\[/.test(source) };
}
var VIEWER_COLUMN_PX = 32.2;
var GRID_COLUMNS2 = 43;
var WIDTH_SENSITIVE = /* @__PURE__ */ new Set([
  "ShadText",
  "ShadHeading",
  "ShadAlert",
  "ShadCardGrid",
  "ShadImage",
  "ShadSwitch",
  "ShadCheckbox",
  "ShadInput",
  "ShadSelect",
  "ShadDatePicker",
  "ShadNumberInput",
  "ShadCurrencyInput",
  "ShadMultiselect",
  "ShadCombobox",
  "ShadPasswordInput",
  "ShadPhoneInput",
  "ShadTimePicker",
  "ShadDateTimePicker",
  "ShadTagsInput",
  "ShadOtpInput",
  "ShadColorPicker"
]);
var valueOf2 = (entry) => entry && typeof entry === "object" && !Array.isArray(entry) && "value" in entry ? entry.value : entry;
var asText = (v) => v === void 0 || v === null ? void 0 : typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v);
var listCount = (raw) => {
  if (raw === void 0)
    return void 0;
  const bare = raw.trim().replace(/^\{\{\s*|\s*\}\}$/g, "").trim();
  if (!bare.startsWith("[") || !bare.endsWith("]"))
    return void 0;
  try {
    const parsed = JSON.parse(bare.replace(/'/g, '"'));
    return Array.isArray(parsed) ? parsed.length : void 0;
  } catch {
    let depth = 0;
    let items = 0;
    let any = false;
    let quote = "";
    for (const ch of bare.slice(1, -1)) {
      if (quote) {
        if (ch === quote)
          quote = "";
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`")
        quote = ch;
      else if ("([{".includes(ch))
        depth += 1;
      else if (")]}".includes(ch))
        depth -= 1;
      else if (ch === "," && depth === 0)
        items += 1;
      if (!/\s/.test(ch))
        any = true;
    }
    return any ? items + 1 : 0;
  }
};
function fitPackHeights(components) {
  const notes = [];
  const byRef = /* @__PURE__ */ new Map();
  for (const c of components)
    if (c && (c.clientRef ?? c.name))
      byRef.set(c.clientRef ?? c.name, c);
  const rectOf = (c) => c.layouts?.desktop ?? c.layout;
  const drawnWidth = (c, depth = 0) => {
    const rect = rectOf(c);
    if (!rect || depth > 20)
      return void 0;
    const parent = c.parentRef ? byRef.get(c.parentRef) : void 0;
    if (parent?.type === "FlexContainer")
      return rect.fillWidth === false && typeof rect.widthPx === "number" ? rect.widthPx : void 0;
    if (typeof rect.width !== "number")
      return void 0;
    if (!c.parentRef && !c.parent)
      return rect.width * VIEWER_COLUMN_PX;
    const outer = parent ? drawnWidth(parent, depth + 1) : void 0;
    return outer === void 0 ? void 0 : rect.width / GRID_COLUMNS2 * outer;
  };
  for (const c of components) {
    if (!c || !c.type?.startsWith("Shad"))
      continue;
    const rect = rectOf(c);
    if (!rect || typeof rect.height !== "number")
      continue;
    const width = drawnWidth(c);
    if (width === void 0 && WIDTH_SENSITIVE.has(c.type))
      continue;
    const props2 = c.properties ?? {};
    const defaults = packDefaultDefinition(c.type)?.properties ?? {};
    const raw = (key2) => {
      const v = asText(valueOf2(key2 in props2 ? props2[key2] : defaults[key2]));
      return key2 in props2 || v !== void 0 && v !== "" ? v : void 0;
    };
    const input = {
      type: c.type,
      widthPx: width ?? 300,
      attr: raw,
      has: (key2) => key2 in props2 && (asText(valueOf2(props2[key2])) ?? "").trim() !== "",
      text: (key2) => {
        const t = raw(key2);
        if (t === void 0)
          return void 0;
        const bound = t.includes("{{");
        return { text: t.replace(/\{\{[\s\S]*?\}\}/g, "00000000"), bound };
      },
      count: (key2) => listCount(raw(key2)),
      itemsHave: (key2, field) => new RegExp(`["']?${field}["']?\\s*:\\s*(?!["']{2}|null\\b)`).test(raw(key2) ?? "")
    };
    const drawn = drawnPackHeight(input);
    if (!drawn?.exact || drawn.height === rect.height)
      continue;
    const parent = c.parentRef ? byRef.get(c.parentRef) : void 0;
    const was = rect.height;
    [c.layout, c.layouts?.desktop].forEach((r) => {
      if (r && typeof r.height === "number")
        r.height = drawn.height;
    });
    const moved = parent?.type === "FlexContainer" ? 0 : moveBelow(components, c, was, drawn.height);
    notes.push({ component: c, was, moved });
  }
  return notes;
}
function reportPackHeights(notes, warnings) {
  for (const { component: c, was, moved } of notes) {
    const now = Number((c.layouts?.desktop ?? c.layout)?.height);
    if (!Number.isFinite(now) || now === was)
      continue;
    warnings.push(`${c.type} "${c.name}" was ${was}px tall; it is now ${now}px, the height the app draws it at (it fits its content there), so the editor draws it the same${moved ? ` (${moved} component${moved > 1 ? "s" : ""} below it moved ${now < was ? "up" : "down"} ${Math.abs(now - was)}px)` : ""}.`);
  }
}
var FIELD_TYPES = /* @__PURE__ */ new Set([
  "ShadInput",
  "ShadSelect",
  "ShadDatePicker",
  "ShadDateTimePicker",
  "ShadTimePicker",
  "ShadCombobox",
  "ShadMultiselect",
  "ShadNumberInput",
  "ShadCurrencyInput",
  "ShadPhoneInput",
  "ShadPasswordInput",
  "ShadTagsInput",
  "ShadColorPicker",
  "ShadSlider"
]);
var ACTION_TYPES = /* @__PURE__ */ new Set(["ShadButton", "ShadButtonGroup", "ShadDropdownMenu"]);
var INLINE_TYPES = /* @__PURE__ */ new Set([
  ...FIELD_TYPES,
  ...ACTION_TYPES,
  "ShadBadge",
  "ShadText",
  "ShadToggleGroup",
  "ShadSwitch",
  "ShadCheckbox",
  "ShadLink",
  "ShadIcon",
  "ShadTags",
  "ShadSpinner"
]);
var valueOf3 = (entry) => entry && typeof entry === "object" && !Array.isArray(entry) && "value" in entry ? entry.value : entry;
var text2 = (entry) => {
  const v = valueOf3(entry);
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
};
var props = (component) => component.properties && typeof component.properties === "object" ? component.properties : {};
var prop2 = (component, key2) => props(component)[key2];
var styleText = (component, key2) => text2(component.styles && typeof component.styles === "object" ? component.styles[key2] : void 0);
var refOf2 = (component) => component.clientRef ?? component.name;
var setProp = (component, key2, value) => {
  const current = props(component)[key2];
  component.properties = {
    ...props(component),
    [key2]: current && typeof current === "object" && !Array.isArray(current) ? { ...current, value } : { value }
  };
};
var isRow = (component) => component.type === "FlexContainer" && text2(prop2(component, "direction")) === "row";
var isLabelledField = (component) => FIELD_TYPES.has(component.type) && text2(prop2(component, "label")) !== "";
var isSurface = (component) => {
  if (component.type !== "FlexContainer")
    return false;
  if (text2(prop2(component, "cardStyle")) === "shadcnCard")
    return true;
  const background = styleText(component, "backgroundColor").toLowerCase();
  return background !== "" && background !== "transparent" && !/^#[0-9a-f]{6}00$/.test(background);
};
var isTitle = (component, children) => component.type === "ShadHeading" || component.type === "FlexContainer" && !isRow(component) && children(refOf2(component) ?? "").some((inner) => inner.type === "ShadHeading");
var HEADING_PX = { h1: 36, h2: 30, h3: 24, h4: 20 };
var headingLineWidth = (component) => {
  const raw = text2(prop2(component, "text"));
  if (!raw || raw.includes("{{"))
    return null;
  const size = HEADING_PX[text2(prop2(component, "level"))] ?? HEADING_PX.h2;
  return Math.ceil(raw.length * size * (size >= 36 ? 0.6 : 0.56) + 8);
};
var fixedRects = (component) => [component.layout, component.layouts?.desktop].filter((rect) => !!rect && rect.fillWidth === false && typeof rect.widthPx === "number");
var META_TYPES = /* @__PURE__ */ new Set(["ShadText", "ShadBadge", "ShadTags"]);
var shownText = (raw) => raw.replace(/\{\{([\s\S]*?)\}\}/g, (_, code) => {
  const words = [...code.matchAll(/'([^']*)'|"([^"]*)"|`([^`$]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
  if (!words.length)
    return "0000";
  const values = code.split(/'[^']*'|"[^"]*"|`[^`$]*`/).filter((part) => /[A-Za-z0-9_)\]]/.test(part)).length;
  return words.join("") + "00".repeat(Math.max(1, values));
});
var PAGE_MARGIN = 24;
var LABELLED_FIELD_TYPES = /* @__PURE__ */ new Set([
  "ShadInput",
  "ShadSelect",
  "ShadMultiSelect",
  "ShadCombobox",
  "ShadCurrencyInput",
  "ShadNumberInput",
  "ShadDatePicker",
  "ShadDateRangePicker",
  "ShadTimePicker",
  "ShadPhoneInput",
  "ShadEmailInput",
  "ShadPasswordInput"
]);
function polishFlexRows(input) {
  const warnings = [];
  if (!Array.isArray(input) || !input.length)
    return { components: Array.isArray(input) ? [...input] : [], warnings };
  const components = input.map((component) => component && typeof component === "object" ? {
    ...component,
    properties: { ...props(component) },
    ...component.layout ? { layout: { ...component.layout } } : {},
    ...component.layouts ? {
      layouts: {
        ...component.layouts,
        ...component.layouts.desktop ? { desktop: { ...component.layouts.desktop } } : {}
      }
    } : {}
  } : component);
  const childrenOf = (ref) => components.filter((component) => component && component.parentRef === ref && !component.slotName);
  const DIALOG_TYPES3 = /* @__PURE__ */ new Set(["ShadDialog", "ModalV2", "Modal"]);
  const isRootLevel = (c) => !c.parentRef && !c.parent;
  const topOf = (c) => Number(c.layout?.top ?? c.layouts?.desktop?.top);
  for (const host of [...components]) {
    if (!host || host.type !== "FlexContainer" || !isRootLevel(host))
      continue;
    const ref = refOf2(host);
    const inner = components.filter((c) => c && c.parentRef === ref);
    if (!inner.length || !inner.every((c) => DIALOG_TYPES3.has(c.type)))
      continue;
    inner.forEach((dialog) => {
      delete dialog.parentRef;
      delete dialog.slotName;
    });
    components.splice(components.indexOf(host), 1);
    const hostTop = topOf(host);
    const below = components.filter((c) => c && isRootLevel(c) && !DIALOG_TYPES3.has(c.type) && topOf(c) > hostTop);
    const nextTop = below.length ? Math.min(...below.map(topOf)) : NaN;
    const lift = Number.isFinite(hostTop) && Number.isFinite(nextTop) ? nextTop - hostTop : 0;
    if (lift > 0) {
      below.forEach((c) => {
        [c.layout, c.layouts?.desktop].forEach((rect) => {
          if (rect && typeof rect.top === "number")
            rect.top -= lift;
        });
      });
    }
    warnings.push(`"${host.name}" held only dialogs, which draw nothing until opened, so it showed as an empty band; the dialogs now sit at the page root, the container is gone${lift > 0 ? ` and the sections below moved up ${lift}px` : ""}.`);
  }
  for (const root of components) {
    if (!root || root.type !== "FlexContainer" || root.parentRef || root.parent)
      continue;
    const dynamic = text2(prop2(root, "dynamicHeight")).replace(/[{}\s]/g, "");
    if (dynamic === "true")
      continue;
    setProp(root, "dynamicHeight", "{{true}}");
  }
  for (const root of components) {
    if (!root || root.type !== "FlexContainer" || root.parentRef || root.parent)
      continue;
    const rect = root.layouts?.desktop ?? root.layout;
    if (!rect || typeof rect.left !== "number" || typeof rect.width !== "number")
      continue;
    if (rect.width < 39 || rect.left >= 2 && rect.left + rect.width <= 41)
      continue;
    const band = styleText(root, "backgroundColor").toLowerCase();
    if (band && band !== "transparent" && !band.startsWith("var(--cc-appbackground"))
      continue;
    const raw = text2(prop2(root, "padding"));
    const padding = raw === "" ? 12 : Number(raw) || 0;
    if (padding >= PAGE_MARGIN)
      continue;
    setProp(root, "padding", PAGE_MARGIN);
  }
  const heightOf2 = (c) => Number(c.layout?.height ?? c.layouts?.desktop?.height ?? NaN);
  for (const sheet of components) {
    if (!sheet || sheet.type !== "ShadDialog" || text2(prop2(sheet, "variant")) !== "sheet")
      continue;
    if (["xl", "fullscreen"].includes(text2(prop2(sheet, "size"))))
      continue;
    const descendants = [];
    const queue = [refOf2(sheet)];
    while (queue.length && descendants.length < 400) {
      const parent = queue.shift();
      for (const c of components) {
        if (c && parent && c.parentRef === parent) {
          descendants.push(c);
          queue.push(refOf2(c));
        }
      }
    }
    const pairRow = descendants.find((c) => isRow(c) && components.filter((x) => x && x.parentRef === refOf2(c) && FIELD_TYPES.has(x.type)).length >= 2);
    if (!pairRow)
      continue;
    setProp(sheet, "size", "xl");
    warnings.push(`Sheet "${sheet.name}" holds fields side by side ("${pairRow.name}"); it now opens at the wide size (xl, 640px).`);
  }
  for (const container of components) {
    if (!container || !isRow(container))
      continue;
    const ref = refOf2(container);
    if (!ref)
      continue;
    let children = childrenOf(ref);
    const label0 = container.name ?? ref;
    children.forEach((card, i) => {
      const next2 = children[i + 1];
      if (!next2 || !isSurface(card) || !text2(prop2(card, "cardTitle")))
        return;
      const cardRef = refOf2(card);
      if (!cardRef || childrenOf(cardRef).length)
        return;
      if (next2.type === "FlexContainer" || ACTION_TYPES.has(next2.type))
        return;
      next2.parentRef = cardRef;
      const order = valueOf3(prop2(container, "childOrder"));
      if (Array.isArray(order)) {
        setProp(container, "childOrder", order.filter((entry) => entry !== refOf2(next2) && entry !== next2.name));
      }
      warnings.push(`"${next2.name}" sat beside the empty card "${card.name}" in row "${label0}"; it is now inside the card.`);
    });
    children = childrenOf(ref);
    if (!isSurface(container) && !text2(prop2(container, "cardTitle"))) {
      const rects = [container.layout, container.layouts?.desktop].filter((rect) => !!rect && typeof rect.height === "number");
      const tallest = Math.max(0, ...children.map((c) => Number(c.layout?.height ?? c.layouts?.desktop?.height ?? 0)).filter(Number.isFinite));
      const rawPadding = text2(prop2(container, "padding"));
      const padding = rawPadding === "" ? 12 : Number(rawPadding) || 0;
      const needed = tallest > 0 ? tallest + padding * 2 + 6 : 0;
      if (needed && rects.length && rects.some((rect) => rect.height < needed)) {
        rects.forEach((rect) => {
          rect.height = Math.max(rect.height, needed);
        });
        warnings.push(`Row "${label0}" was shorter than its tallest child; its height is now ${needed}.`);
      }
    }
    const lone = children.length === 1 ? children[0] : void 0;
    if (lone && lone.type === "ShadButton" && ["flex-end", "end", "center"].includes(text2(prop2(container, "justifyContent")))) {
      const rects = [lone.layout, lone.layouts?.desktop].filter((rect) => !!rect && rect.fillWidth !== false);
      if (rects.length) {
        const caption = text2(prop2(lone, "text")) || text2(prop2(lone, "label"));
        const own = rects.map((rect) => rect.widthPx).find((w) => typeof w === "number" && w > 0);
        const width = own ?? Math.max(96, Math.ceil(caption.length * 8 + (text2(prop2(lone, "icon")) ? 64 : 40)));
        rects.forEach((rect) => {
          rect.fillWidth = false;
          rect.widthPx = width;
        });
        warnings.push(`"${lone.name}" filled row "${label0}" and drew at its left; it now keeps its own width (${width}px).`);
      }
    }
    if (children.length < 2)
      continue;
    const fullWidth = children.filter((child) => {
      const rect = child.layout ?? child.layouts?.desktop;
      return rect && typeof rect.width === "number" && rect.width >= 40 && rect.fillWidth !== true && typeof rect.widthPx !== "number";
    });
    if (fullWidth.length >= 2) {
      fullWidth.forEach((child) => {
        [child.layout, child.layouts?.desktop].forEach((rect) => {
          if (rect)
            rect.fillWidth = true;
        });
      });
      warnings.push(`Row "${label0}": ${fullWidth.length} children were each drawn full-width; they now share the row.`);
    }
    const placed = ["flex-end", "end", "center", "space-between", "space-around", "space-evenly"].includes(text2(prop2(container, "justifyContent")));
    if (placed || children.some((child) => !ACTION_TYPES.has(child.type))) {
      const hasTitle = children.some((c) => isTitle(c, childrenOf));
      for (const child of children) {
        const inline = child.type === "ShadButton" || hasTitle && ["ShadBadge", "ShadTags", "ShadLink"].includes(child.type);
        if (!inline)
          continue;
        const rects = [child.layout, child.layouts?.desktop].filter((rect) => !!rect && rect.fillWidth !== false);
        if (!rects.length)
          continue;
        const caption = text2(prop2(child, "text")) || text2(prop2(child, "label"));
        const fitted = child.type === "ShadButton" ? Math.max(96, Math.ceil(caption.length * 8 + (text2(prop2(child, "icon")) ? 64 : 40))) : Math.min(320, Math.max(48, Math.ceil(caption.length * 7 + 28)));
        const own = rects.map((rect) => rect.widthPx).find((w) => typeof w === "number" && w > 0);
        const width = own ?? fitted;
        rects.forEach((rect) => {
          rect.fillWidth = false;
          rect.widthPx = width;
        });
        warnings.push(`"${child.name}" in row "${label0}" filled the row's width; it now keeps its own (${width}px).`);
      }
    }
    if (children.some((c) => isTitle(c, childrenOf))) {
      const buttonWidth = (button) => {
        const own = [button.layout, button.layouts?.desktop].map((rect) => rect?.widthPx).find((w) => typeof w === "number" && w > 0);
        if (own)
          return own;
        const caption = text2(prop2(button, "text")) || text2(prop2(button, "label"));
        return Math.max(96, Math.ceil(caption.length * 8 + (text2(prop2(button, "icon")) ? 64 : 40)));
      };
      const actionGroup = (c) => {
        if (c.type !== "FlexContainer" || isSurface(c))
          return null;
        const inner = childrenOf(refOf2(c) ?? "");
        return inner.length && inner.every((b) => ACTION_TYPES.has(b.type)) ? inner : null;
      };
      const metaWidth = (c) => {
        if (c.type !== "ShadText" && c.type !== "ShadBadge")
          return null;
        const shown2 = shownText(text2(prop2(c, "text")));
        return shown2.length <= 40 ? Math.min(320, Math.max(48, Math.ceil(shown2.length * 7 + 28))) : null;
      };
      const metaActionGroup = (c) => {
        if (c.type !== "FlexContainer" || isSurface(c) || !isRow(c))
          return null;
        const inner = childrenOf(refOf2(c) ?? "");
        return inner.some((b) => ACTION_TYPES.has(b.type)) && inner.some((b) => !ACTION_TYPES.has(b.type)) && inner.every((b) => ACTION_TYPES.has(b.type) || metaWidth(b) !== null) ? inner : null;
      };
      for (const c of children) {
        const inner = actionGroup(c);
        if (inner && inner.length >= 2 && props(c).flexWrap === void 0)
          setProp(c, "flexWrap", "{{false}}");
        if (!inner || inner.length < 2 || isRow(c))
          continue;
        setProp(c, "direction", "row");
        if (text2(prop2(c, "gap")) === "")
          setProp(c, "gap", 8);
        warnings.push(`"${c.name}" stacked its ${inner.length} buttons beside a title; it now lays them out in a row.`);
      }
      const [first, ...rest] = children;
      if (first && rest.length && isTitle(first, childrenOf) && text2(prop2(container, "justifyContent")) === "space-between") {
        const fills = (c) => [c.layout, c.layouts?.desktop].filter((rect) => !!rect && rect.fillWidth !== false);
        for (const c of rest) {
          const rects = fills(c);
          if (!rects.length)
            continue;
          let width = null;
          const inner = actionGroup(c);
          const mixed = inner ? null : metaActionGroup(c);
          if (mixed) {
            const rawGap = text2(prop2(c, "gap"));
            const gap = rawGap === "" ? 8 : Number(rawGap) || 0;
            const rawPad = text2(prop2(c, "padding"));
            const pad = rawPad === "" ? 12 : Number(rawPad) || 0;
            width = mixed.reduce((sum, b) => sum + (ACTION_TYPES.has(b.type) ? buttonWidth(b) : metaWidth(b) ?? 0), 0) + gap * (mixed.length - 1) + pad * 2 + 4;
            for (const meta of mixed) {
              const own2 = metaWidth(meta);
              if (own2 === null)
                continue;
              if (meta.type === "ShadText" && ["", "left"].includes(styleText(meta, "textAlign"))) {
                meta.styles = { ...meta.styles ?? {}, textAlign: { value: "right" } };
              }
              [meta.layout, meta.layouts?.desktop].forEach((rect) => {
                if (!rect)
                  return;
                rect.fillWidth = false;
                rect.widthPx = own2;
              });
            }
          } else if (inner) {
            const rawGap = text2(prop2(c, "gap"));
            const gap = rawGap === "" ? 8 : Number(rawGap) || 0;
            const rawPad = text2(prop2(c, "padding"));
            const pad = rawPad === "" ? 12 : Number(rawPad) || 0;
            width = inner.reduce((sum, b) => sum + buttonWidth(b), 0) + gap * (inner.length - 1) + pad * 2 + 4;
          } else if (c.type === "ShadText") {
            const shown2 = shownText(text2(prop2(c, "text")));
            if (shown2.length <= 40)
              width = Math.min(320, Math.max(48, Math.ceil(shown2.length * 7 + 28)));
          }
          if (width === null)
            continue;
          const own = width;
          rects.forEach((rect) => {
            rect.fillWidth = false;
            rect.widthPx = own;
          });
          warnings.push(`"${c.name}" in header "${label0}" filled half the header; it now keeps its own width (${own}px).`);
        }
        const titleRects = [first.layout, first.layouts?.desktop].filter(
          // A title the build sized itself (fillWidth:false) keeps its width; space-between still puts the rest right.
          (rect) => !!rect && rect.fillWidth === void 0
        );
        if (titleRects.length && rest.every((c) => !fills(c).length)) {
          titleRects.forEach((rect) => {
            rect.fillWidth = true;
          });
        }
      }
    }
    const align = text2(prop2(container, "alignItems"));
    const label2 = container.name ?? ref;
    if (children.every((child) => INLINE_TYPES.has(child.type)) && children.some(isLabelledField) && children.some((child) => !isLabelledField(child)) && align !== "flex-end") {
      setProp(container, "alignItems", "flex-end");
      warnings.push(`Row "${label2}" has labelled fields beside other controls; its alignItems is now "flex-end" so the field boxes and the controls beside them line up along the bottom.`);
    }
    if (children.length >= 2 && children.every(isLabelledField) && text2(prop2(container, "alignItems")) !== "flex-end") {
      setProp(container, "alignItems", "flex-end");
      warnings.push(`Row "${label2}" holds only labelled fields; its alignItems is now "flex-end" so the field boxes line up along the bottom.`);
    }
    if (children.some(isLabelledField) && children.some((child) => ACTION_TYPES.has(child.type)) && !children.every((child) => INLINE_TYPES.has(child.type)) && align !== "flex-end") {
      setProp(container, "alignItems", "flex-end");
      warnings.push(`Row "${label2}" has a labelled field beside buttons; its alignItems is now "flex-end" so the buttons line up with the field box.`);
    }
    if (text2(prop2(container, "alignItems")) === "flex-end" && children.some(isLabelledField)) {
      for (const button of children.filter((child) => child.type === "ShadButton")) {
        const rects = [button.layout, button.layouts?.desktop].filter((rect) => !!rect);
        if (!rects.length || !rects.some((rect) => typeof rect.height === "number" && rect.height < 40))
          continue;
        rects.forEach((rect) => {
          if (typeof rect.height === "number" && rect.height < 40)
            rect.height = 40;
        });
        warnings.push(`"${button.name}" in row "${label2}" is now 40px tall so its box matches the field box beside it.`);
      }
    }
    if (children.length >= 2 && children.every(isSurface) && align !== "stretch") {
      setProp(container, "alignItems", "stretch");
      warnings.push(`Row "${label2}" holds ${children.length} cards; its alignItems is now stretch so they share one height.`);
    }
    if (children.length >= 2 && children.every(isSurface) && text2(prop2(container, "alignItems")) === "stretch") {
      const contentOf = (card) => {
        const inner = childrenOf(refOf2(card) ?? "");
        const heights = inner.map((c) => Number(c.layout?.height ?? c.layouts?.desktop?.height ?? NaN));
        if (!inner.length || heights.some((h) => !Number.isFinite(h)))
          return { height: NaN };
        const rawGap = text2(prop2(card, "gap"));
        const gap = rawGap === "" ? 8 : Number(rawGap) || 0;
        return { height: heights.reduce((a, b) => a + b, 0) + gap * (inner.length - 1), last: inner[inner.length - 1] };
      };
      const contents = children.map(contentOf);
      const tallest = Math.max(...contents.map((c) => Number.isFinite(c.height) ? c.height : 0));
      contents.forEach(({ height, last }) => {
        if (!last || !Number.isFinite(height) || tallest - height < 24 || !/Chart$/.test(last.type))
          return;
        const grow = tallest - height;
        [last.layout, last.layouts?.desktop].forEach((rect) => {
          if (rect && typeof rect.height === "number")
            rect.height += grow;
        });
        warnings.push(`Chart "${last.name}" grows by ${grow}px to fill its card, which is stretched to the tallest card in row "${label2}".`);
      });
    }
    if (children.length >= 2 && children.some(isSurface)) {
      const rawGap = text2(prop2(container, "gap"));
      const gap = rawGap === "" ? 16 : Number(rawGap) || 0;
      const share = Math.floor((1280 - gap * (children.length - 1)) / children.length);
      for (const card of children) {
        if (!isSurface(card))
          continue;
        const rawPad = text2(prop2(card, "padding"));
        const pad = rawPad === "" ? 12 : Number(rawPad) || 0;
        const own = fixedRects(card).map((rect) => rect.widthPx).find((w) => typeof w === "number" && w > 0);
        const available = (own ?? share) - pad * 2 - 4;
        for (const table of childrenOf(refOf2(card) ?? "")) {
          if (table.type !== "Table")
            continue;
          const columns = valueOf3(prop2(table, "columns"));
          if (!Array.isArray(columns))
            continue;
          const visible = columns.filter((c) => !!c && typeof c === "object" && c.columnVisibility !== false);
          const size = (c) => Number.isFinite(Number(c.columnSize)) ? Number(c.columnSize) : 120;
          const total = visible.reduce((sum, c) => sum + size(c), 0);
          if (!visible.length || total <= available)
            continue;
          if (available / visible.length < 80) {
            warnings.push(`Table "${table.name}" shows ${visible.length} columns (${total}px) in a card about ${available}px wide; show fewer columns there (the 3 or 4 this card is about), or give the card more of the row.`);
            continue;
          }
          const factor = available / total;
          setProp(table, "columns", columns.map((c) => visible.includes(c) ? {
            ...c,
            // A button column keeps room for its button's label.
            columnSize: Math.max(c.columnType === "button" ? 110 : 64, Math.floor(size(c) * factor))
          } : c));
          warnings.push(`Table "${table.name}" in a narrow card: its columns (${total}px) now fit the card's ${available}px.`);
        }
      }
    }
    for (const child of children) {
      if (child.type !== "ShadHeading")
        continue;
      const needed = headingLineWidth(child);
      if (!needed)
        continue;
      const rects = fixedRects(child);
      if (!rects.length || rects.every((rect) => (rect.widthPx ?? 0) >= needed))
        continue;
      rects.forEach((rect) => {
        rect.widthPx = Math.max(rect.widthPx ?? 0, needed);
      });
      warnings.push(`Heading "${child.name}" in row "${label2}" was too narrow for one line of its text; its widthPx is now ${needed}.`);
    }
    if (children.some((child) => child.type === "ShadHeading") && children.some((child) => META_TYPES.has(child.type)) && children.every((child) => child.type === "ShadHeading" || META_TYPES.has(child.type)) && ["", "center", "flex-start"].includes(align)) {
      setProp(container, "alignItems", "last baseline");
      warnings.push(`Row "${label2}" pairs a heading with meta text; its alignItems is now "last baseline" so they share a baseline.`);
    }
    if (text2(prop2(container, "justifyContent")) === "space-between" && children.length >= 3) {
      const first = children[0];
      if (isTitle(first, childrenOf)) {
        const rects = [first.layout, first.layouts?.desktop].filter((rect) => !!rect && rect.fillWidth !== true);
        if (rects.length) {
          rects.forEach((rect) => {
            rect.fillWidth = true;
          });
          warnings.push(`Row "${label2}": the title now takes the free space, so the items after it sit together at the right of the header.`);
        }
      }
    }
    const authored = valueOf3(prop2(container, "childOrder"));
    const authoredOrder = Array.isArray(authored) ? authored.filter((entry) => typeof entry === "string") : null;
    const ordered = authoredOrder?.length ? [
      ...authoredOrder.map((name) => children.find((child) => refOf2(child) === name || child.name === name)).filter((child) => !!child),
      ...children.filter((child) => !authoredOrder.includes(refOf2(child) ?? "") && !authoredOrder.includes(child.name))
    ] : children;
    const titleIndex = ordered.findIndex((child) => isTitle(child, childrenOf));
    if (titleIndex <= 0)
      continue;
    const before = ordered.slice(0, titleIndex);
    const leadingActions = before.filter((child) => ACTION_TYPES.has(child.type));
    if (!leadingActions.length)
      continue;
    const next = [
      ...before.filter((child) => !ACTION_TYPES.has(child.type)),
      ...ordered.slice(titleIndex),
      ...leadingActions
    ];
    if (authoredOrder?.length) {
      setProp(container, "childOrder", next.map((child) => authoredOrder.includes(child.name) ? child.name : refOf2(child)));
    } else {
      const slots = components.map((component, index) => component && component.parentRef === ref && !component.slotName ? index : -1).filter((index) => index >= 0);
      slots.forEach((slot, i) => {
        components[slot] = next[i];
      });
    }
    warnings.push(`Row "${label2}": ${leadingActions.map((child) => `"${child.name}"`).join(", ")} came before the title; moved after it so the page action sits at the right of the header.`);
  }
  const firstOf = (parent) => {
    const inner = childrenOf(refOf2(parent) ?? "");
    const authored = valueOf3(prop2(parent, "childOrder"));
    const first = Array.isArray(authored) && typeof authored[0] === "string" ? inner.find((c) => refOf2(c) === authored[0] || c.name === authored[0] || c.id === authored[0]) : void 0;
    return first ?? inner[0];
  };
  for (const card of components) {
    if (!card || !isSurface(card))
      continue;
    const title = text2(prop2(card, "cardTitle"));
    if (!title)
      continue;
    let node = firstOf(card);
    for (let depth = 0; node && node.type === "FlexContainer" && !isSurface(node) && depth < 2; depth++)
      node = firstOf(node);
    if (node?.type !== "ShadHeading")
      continue;
    warnings.push(`Card "${card.name}" is already titled "${title}" and opens with heading "${text2(prop2(node, "text"))}": two section titles stacked read as a card in a card. Keep one: drop the heading (and its caption) or clear cardTitle and cardExtra.`);
  }
  const dialogRefs = new Set(components.filter((c) => c && (c.type === "ShadDialog" || c.type === "ModalV2")).map((c) => refOf2(c)).filter(Boolean));
  for (const heading of components) {
    if (!heading || heading.type !== "ShadHeading" || heading.slotName !== "header" || !dialogRefs.has(heading.parentRef))
      continue;
    const level = text2(prop2(heading, "level")) || "h2";
    if (level !== "h1" && level !== "h2")
      continue;
    setProp(heading, "level", "h3");
    warnings.push(`Heading "${heading.name}" in a dialog header was ${level}; it is now h3, so a long title fits the header.`);
  }
  const DIALOGS = /* @__PURE__ */ new Set(["ShadDialog", "ModalV2"]);
  for (const dialog of [...components]) {
    if (!dialog || !DIALOGS.has(dialog.type))
      continue;
    const ref = refOf2(dialog);
    if (!ref)
      continue;
    const bare = components.filter((c) => c && c.parentRef === ref && c.slotName === "footer" && c.type === "ShadButton");
    if (bare.length < 2 || components.some((c) => c && c.parentRef === ref && c.slotName === "footer" && c.type !== "ShadButton"))
      continue;
    const rowRef = `${ref}FooterRow`;
    if (components.some((c) => c && refOf2(c) === rowRef))
      continue;
    const leftOf = (c) => Number(c.layout?.left ?? c.layouts?.desktop?.left ?? 0);
    const ordered = [...bare].sort((a, b) => leftOf(a) - leftOf(b));
    const top = Math.min(...bare.map((c) => Number(c.layout?.top ?? c.layouts?.desktop?.top ?? 0)));
    const row = {
      name: rowRef,
      type: "FlexContainer",
      clientRef: rowRef,
      parentRef: ref,
      slotName: "footer",
      properties: {
        direction: { value: "row" },
        justifyContent: { value: "flex-end" },
        alignItems: { value: "center" },
        gap: { value: 8 },
        padding: { value: 0 },
        dynamicHeight: { value: "{{true}}" }
      },
      layout: { top: Number.isFinite(top) ? top : 0, left: 0, width: 43, height: 48 }
    };
    for (const button of ordered) {
      button.parentRef = rowRef;
      delete button.slotName;
      const label2 = text2(prop2(button, "text"));
      const width = Math.max(80, Math.ceil(label2.length * 8 + (text2(prop2(button, "icon")) ? 64 : 40)));
      [button.layout, button.layouts?.desktop].forEach((rect) => {
        if (!rect)
          return;
        rect.fillWidth = false;
        rect.widthPx = rect.widthPx ?? width;
      });
    }
    const firstIndex = Math.min(...ordered.map((c) => components.indexOf(c)));
    const rest = components.filter((c) => !ordered.includes(c));
    rest.splice(Math.min(firstIndex, rest.length), 0, row, ...ordered);
    components.splice(0, components.length, ...rest);
    warnings.push(`Dialog "${dialog.name}": its ${ordered.length} footer buttons were placed by hand with uneven gaps; they now sit in one row "${rowRef}" at the right, in their order (${ordered.map((c) => `"${c.name}"`).join(", ")}).`);
  }
  const packNotes = fitPackHeights(components);
  const fittedBoxes = fitFlexHeights(components, warnings);
  reportPackHeights(packNotes, warnings);
  {
    const gridCards = components.filter((c) => c && !c.parentRef && !c.parent && (isSurface(c) || c.type === "ShadStat") && !fittedBoxes.has(c) && Number.isFinite(heightOf2(c)));
    const lines = /* @__PURE__ */ new Map();
    for (const c of gridCards) {
      const top = Number(c.layout?.top ?? c.layouts?.desktop?.top);
      if (!Number.isFinite(top))
        continue;
      const key2 = [...lines.keys()].find((t) => Math.abs(t - top) <= 10) ?? top;
      lines.set(key2, [...lines.get(key2) ?? [], c]);
    }
    for (const line of lines.values()) {
      if (line.length < 2)
        continue;
      const tallest = Math.max(...line.map(heightOf2));
      if (line.every((c) => heightOf2(c) === tallest))
        continue;
      for (const c of line) {
        [c.layout, c.layouts?.desktop].forEach((rect) => {
          if (rect && typeof rect.height === "number")
            rect.height = tallest;
        });
      }
      warnings.push(`Cards ${line.map((c) => `"${c.name}"`).join(", ")} sit side by side; they now share one height (${tallest}px).`);
    }
  }
  const flexRefs = new Set(components.filter((c) => c?.type === "FlexContainer").map((c) => refOf2(c)));
  const rectOf = (c) => c.layouts?.desktop ?? c.layout;
  const placeOf = (c) => String(c.parentRef ?? c.parent ?? "") + "|" + String(c.slotName ?? "");
  const labelled = components.filter((c) => {
    const label2 = props(c).label?.value;
    return c && LABELLED_FIELD_TYPES.has(c.type) && typeof label2 === "string" && label2.trim() !== "" && rectOf(c) && !flexRefs.has(String(c.parentRef ?? ""));
  });
  for (const button of components) {
    if (!button || button.type !== "ShadButton" || flexRefs.has(String(button.parentRef ?? "")))
      continue;
    const b = rectOf(button);
    if (!b || typeof b.top !== "number" || (b.height ?? 0) > 44)
      continue;
    const field = labelled.find((f) => {
      const r = rectOf(f);
      if (placeOf(f) !== placeOf(button) || typeof r.top !== "number")
        return false;
      const sameRow = b.top >= r.top - 4 && b.top < r.top + 18;
      const apart = (b.left ?? 0) >= (r.left ?? 0) + (r.width ?? 0) || (r.left ?? 0) >= (b.left ?? 0) + (b.width ?? 0);
      return sameRow && apart;
    });
    if (!field)
      continue;
    const top = rectOf(field).top + 22;
    b.top = top;
    b.height = 40;
    warnings.push(`Button "${button.name}" sat at the top of a row of labelled fields; it now sits at ${top} (40px tall) so it lines up with the field boxes, not the labels.`);
  }
  const accents = unifyChartAccents(components);
  const tables = packTableLook(accents.components);
  return { components: tables.components, warnings: [...warnings, ...accents.warnings, ...tables.warnings] };
}
var PAGE_ARCHETYPES = ["catalog", "personal-overview", "register", "queue-board", "other"];
var MAIN_SURFACE = {
  catalog: { types: /* @__PURE__ */ new Set(["ShadCardGrid"]), label: "a photo card grid (ShadCardGrid)" },
  "personal-overview": {
    types: /* @__PURE__ */ new Set(["ShadSummaryStrip", "ShadStat", "ShadProgress", "ShadCircularProgress"]),
    label: "the period figures (ShadSummaryStrip, then progress tiles)"
  },
  register: { types: /* @__PURE__ */ new Set(["Table", "ShadTable"]), label: 'the records table (Table with tableLook "shadcn")' },
  "queue-board": {
    types: /* @__PURE__ */ new Set(["ShadRecordList", "Table", "ShadTable", "ShadKanban", "ShadCardGrid"]),
    label: "the work itself (a needs-attention ShadRecordList, the queue table or a ShadKanban)"
  }
};
var FILTER_TYPES = /* @__PURE__ */ new Set(["ShadInput", "ShadToggleGroup", "ShadSelect", "ShadTabs", "ShadCombobox", "ShadMultiselect"]);
var DIALOG_TYPES2 = /* @__PURE__ */ new Set(["ShadDialog", "Modal", "ModalV2"]);
var SHORT_LIST_MAX = 36;
var isChart = (type) => /^Shad\w*Chart$/.test(type ?? "");
var valueOf4 = (bag, key2) => {
  const entry = bag?.[key2];
  return entry && typeof entry === "object" && !Array.isArray(entry) && "value" in entry ? entry.value : entry;
};
var textOf = (bag, key2) => {
  const v = valueOf4(bag, key2);
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
};
var refOf3 = (c) => c.clientRef ?? c.name ?? "";
var label = (c) => `"${c.name ?? c.clientRef ?? c.type}"`;
function readingOrder(components) {
  const refs = new Set(components.map(refOf3).filter(Boolean));
  const parentOf = (c) => {
    const p = c.parentRef ?? c.parent;
    return p && refs.has(p) ? p : void 0;
  };
  const children = /* @__PURE__ */ new Map();
  for (const c of components) {
    const p = parentOf(c);
    if (p)
      children.set(p, [...children.get(p) ?? [], c]);
  }
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const visit = (c) => {
    if (seen.has(c) || DIALOG_TYPES2.has(c.type ?? ""))
      return;
    seen.add(c);
    out.push(c);
    for (const child of children.get(refOf3(c)) ?? [])
      visit(child);
  };
  for (const c of components)
    if (!parentOf(c))
      visit(c);
  return out;
}
function chartColourWarnings(chart) {
  const series = valueOf4(chart.properties, "yFields");
  const parts = chart.type === "ShadPieChart" || chart.type === "ShadFunnelChart" ? "slice" : Array.isArray(series) && series.length > 1 ? "series" : null;
  if (!parts)
    return [];
  const colors = valueOf4(chart.properties, "colors");
  const literal2 = Array.isArray(colors) ? colors : null;
  const bound = typeof colors === "string" && colors.includes("{{") && !/^\{\{\s*\[\s*\]\s*\}\}$/.test(colors.trim());
  if (bound)
    return [];
  if (!literal2 || literal2.length === 0) {
    return [
      `Chart ${label(chart)} draws each ${parts} in the default palette: set colors to explicit, distinct hues that sit with the theme (one family, clearly different lightness or hue per ` + parts + "), so no pair clashes and no slice disappears."
    ];
  }
  const norm = literal2.map((c) => String(c).trim().toLowerCase());
  if (new Set(norm).size < norm.length) {
    return [`Chart ${label(chart)} repeats a colour in colors (${literal2.join(", ")}): give each ${parts} its own hue.`];
  }
  return [];
}
function headerActionWarnings(order, components) {
  const first = order.find((c) => c.type === "ShadHero" || c.type === "ShadHeading");
  if (!first)
    return [];
  if (first.type === "ShadHero") {
    const primary = textOf(first.properties, "actionLabel");
    const secondary = textOf(first.properties, "secondaryActionLabel");
    return primary && secondary ? [`Header ${label(first)} offers two actions ("${primary}", "${secondary}"): keep the one the page is for; move the other into the page (a card's action, a filter or the nav).`] : [];
  }
  const byRef = new Map(components.map((c) => [refOf3(c), c]));
  let row;
  let at = first;
  for (let i = 0; i < 2 && at; i++) {
    at = byRef.get(at.parentRef ?? at.parent ?? "");
    if (at?.type === "FlexContainer" && textOf(at.properties, "direction") === "row") {
      row = at;
      break;
    }
  }
  if (!row)
    return [];
  const inRow = /* @__PURE__ */ new Set([refOf3(row)]);
  const buttons = [];
  for (const c of order) {
    const p = c.parentRef ?? c.parent ?? "";
    if (!inRow.has(p))
      continue;
    inRow.add(refOf3(c));
    if (c.type === "ShadButton")
      buttons.push(c);
  }
  return buttons.length > 1 ? [`Header row ${label(row)} holds ${buttons.length} buttons (${buttons.map(label).join(", ")}): keep one primary action in the header; the rest belong in the page or the nav.`] : [];
}
function lintPageArchetype(archetype, components) {
  const kind = (archetype ?? "").trim();
  if (!kind)
    return [];
  if (!PAGE_ARCHETYPES.includes(kind)) {
    return [`Archetype "${kind}" is not one of ${PAGE_ARCHETYPES.join(", ")}; use "other" for a page that is none of them.`];
  }
  if (kind === "other")
    return [];
  const prefix = `Archetype "${kind}": `;
  const order = readingOrder(components);
  const warnings = [];
  const main = MAIN_SURFACE[kind];
  const mainAt = order.findIndex((c) => main.types.has(c.type ?? ""));
  const chartAt = order.findIndex((c) => isChart(c.type));
  if (mainAt < 0) {
    warnings.push(`the page is built around ${main.label}, and this plan has none.`);
  } else if (chartAt >= 0 && chartAt < mainAt) {
    warnings.push(`chart ${label(order[chartAt])} comes before ${label(order[mainAt])}: the main surface opens the page; a chart, if it earns a place, sits beside or below it, never as the first thing under the header.`);
  }
  const has = (type) => order.some((c) => c.type === type);
  const filterBefore = (index) => order.slice(0, Math.max(index, 0)).some((c) => FILTER_TYPES.has(c.type ?? ""));
  const hasDialog = components.some((c) => DIALOG_TYPES2.has(c.type ?? ""));
  if (kind === "catalog" && mainAt >= 0) {
    const grid = order[mainAt];
    if (!filterBefore(mainAt))
      warnings.push(`no search or filter bar above ${label(grid)}: put a search input and a course/kind toggle in a row between the hero and the grid.`);
    if (!hasDialog)
      warnings.push('no detail sheet: a card click opens a ShadDialog (variant "sheet") with the full record.');
  }
  if (kind === "register" && mainAt >= 0) {
    if (!filterBefore(mainAt))
      warnings.push(`no filter row above ${label(order[mainAt])}: a register is read through a period or status toggle and a select.`);
    if (!hasDialog)
      warnings.push('no detail sheet: a row click opens a ShadDialog (variant "sheet") with the record and its actions.');
  }
  if (kind === "personal-overview") {
    if (!has("ShadSummaryStrip"))
      warnings.push("no ShadSummaryStrip under the hero: the period's four key figures go in one strip.");
    const progress = order.some((c) => c.type === "ShadProgress" || c.type === "ShadCircularProgress" || c.type === "ShadStat" && valueOf4(c.properties, "progress") !== void 0);
    if (!progress)
      warnings.push("no progress grid: show each goal or budget as a ShadStat with progress (or ShadProgress) against its limit.");
  }
  if (kind === "queue-board" && !has("ShadSummaryStrip")) {
    warnings.push("no ShadSummaryStrip: a queue opens with its counts (open, overdue, unassigned, done this week) in one strip.");
  }
  for (const chart of order.filter((c) => isChart(c.type)))
    warnings.push(...chartColourWarnings(chart));
  warnings.push(...headerActionWarnings(order, components));
  if (order.length > SHORT_LIST_MAX) {
    warnings.push(`${order.length} components outside dialogs: a ${kind} page reads best with a short list (the blueprint has about 10 to 20); merge repeated tiles into one bound component and drop sections the page does not need.`);
  }
  return warnings.map((w) => prefix + w);
}
var AUTO_MATERIALIZE_DEFAULTS = /* @__PURE__ */ new Set(["Kanban"]);
var TOOLJET_DESKTOP_GRID_COLUMNS = 43;
function wrappedValues(keys, defaults) {
  if (!keys?.length)
    return void 0;
  return Object.fromEntries(keys.map((key2) => [key2, { value: defaults[key2] ?? "" }]));
}
function childLayout(child, parentType, index) {
  const schema = getComponentSchema(child.componentName);
  if (parentType === "Kanban" && child.componentName === "Text") {
    return { top: index === 0 ? 12 : 44, left: 2, width: 39, height: child.layout?.height ?? 30 };
  }
  return {
    top: child.layout?.top ?? 0,
    left: child.layout?.left ?? 0,
    width: child.layout?.width ?? (schema?.defaultSize?.width ?? 1) * 100 / TOOLJET_DESKTOP_GRID_COLUMNS,
    height: child.layout?.height ?? schema?.defaultSize?.height ?? 40
  };
}
function childName(parentName, child, index) {
  const cardField = Object.values(child.defaultValue ?? {}).find((value) => typeof value === "string")?.match(/cardData\.([A-Za-z0-9_]+)/)?.[1];
  const baseRole = cardField ?? child.accessorKey ?? child.componentName;
  const role = baseRole.charAt(0).toUpperCase() + baseRole.slice(1) + (cardField ? "" : index + 1);
  return `${parentName}Card${role}`;
}
function materializeRequiredDefaultChildren(input) {
  const explicitParentRefs = new Set(input.flatMap((component) => component.parentRef && (!component.slotName || component.slotName === "body") ? [component.parentRef] : []));
  const components = [];
  const warnings = [];
  let materializedChildren = 0;
  input.forEach((original) => {
    if (!AUTO_MATERIALIZE_DEFAULTS.has(original.type)) {
      components.push(original);
      return;
    }
    const schema = getComponentSchema(original.type);
    const defaults = schema?.defaultChildren ?? [];
    if (!defaults.length || explicitParentRefs.has(componentRef(original))) {
      components.push(original);
      return;
    }
    const clientRef = componentRef(original);
    components.push(original);
    defaults.forEach((child, childIndex) => {
      const defaultValue = child.defaultValue ?? {};
      components.push({
        name: childName(original.name, child, childIndex),
        type: child.componentName,
        properties: wrappedValues(child.properties, defaultValue) ?? {},
        styles: wrappedValues(child.styles, defaultValue),
        layout: childLayout(child, original.type, childIndex),
        parentRef: clientRef
      });
    });
    materializedChildren += defaults.length;
    warnings.push(`Kanban "${original.name}" had no explicit card children; materialized ${defaults.length} catalog default children so cards render content. For wrapped multi-line card text, use add_components with a Kanban client_ref and an explicit Html child using the matching parent_ref.`);
  });
  return { components, warnings, materializedChildren };
}
function matchPlannedPage(pages, name, plannedNames, claimed = /* @__PURE__ */ new Set()) {
  const byName = pages.find((page) => page.name === name && !claimed.has(page.id));
  if (byName || name !== "Home" || pages.some((page) => page.name === "Home"))
    return byName;
  return pages.find((page) => page.handle === "home" && !claimed.has(page.id) && !plannedNames.has(page.name ?? ""));
}
var member = (n) => n && ["MemberExpression", "OptionalMemberExpression"].includes(n.type);
var key = (n) => n.computed ? n.property?.type === "StringLiteral" ? n.property.value : void 0 : n.property?.name;
var unwrap = (v) => v && typeof v === "object" && "value" in v ? v.value : v;
function inputRefs(value) {
  const refs = /* @__PURE__ */ new Set();
  const scan = (v) => {
    if (Array.isArray(v)) {
      v.forEach(scan);
      return;
    }
    if (v && typeof v === "object") {
      Object.values(v).forEach(scan);
      return;
    }
    if (typeof v !== "string")
      return;
    const binding = v.trim().match(/^\{\{([\s\S]*)\}\}$/);
    if (!binding)
      return;
    let root;
    try {
      root = parseExpression(binding[1]);
    } catch {
      return;
    }
    const found = /* @__PURE__ */ new Set();
    let uncertain = false;
    const visit = (n) => {
      if (!n || typeof n !== "object")
        return;
      if (Array.isArray(n)) {
        n.forEach(visit);
        return;
      }
      if (n.params || n.type === "VariableDeclarator" || n.type === "WithStatement")
        uncertain = true;
      if (member(n) && ["value", "selectedDate", "isValid"].includes(key(n)) && member(n.object)) {
        const owner = n.object;
        if (owner.object?.type === "Identifier" && owner.object.name === "components" && key(owner))
          found.add(key(owner));
      }
      Object.values(n).forEach(visit);
    };
    visit(root);
    if (!uncertain)
      found.forEach((name) => refs.add(name));
  };
  scan(value);
  return refs;
}
function truthyOnlyRequiredText(value, disabled) {
  const raw = unwrap(value);
  if (typeof raw !== "string")
    return /* @__PURE__ */ new Set();
  const binding = raw.trim().match(/^\{\{([\s\S]*)\}\}$/);
  if (!binding)
    return /* @__PURE__ */ new Set();
  let root;
  try {
    root = parseExpression(binding[1]);
  } catch {
    return /* @__PURE__ */ new Set();
  }
  const refs = /* @__PURE__ */ new Set();
  const rooted = (n, name) => member(n) && n.object?.type === "Identifier" && n.object.name === name && key(n);
  const visit = (n) => {
    if (n.type === "LogicalExpression" && n.operator === (disabled ? "||" : "&&"))
      return visit(n.left) && visit(n.right);
    if (disabled && n.type === "UnaryExpression" && n.operator === "!") {
      const v2 = n.argument;
      if (member(v2) && key(v2) === "value" && rooted(v2.object, "components")) {
        refs.add(key(v2.object));
        return true;
      }
    }
    if (!disabled && member(n) && key(n) === "value" && rooted(n.object, "components")) {
      refs.add(key(n.object));
      return true;
    }
    const v = n.type === "UnaryExpression" && n.operator === "!" ? n.argument : n;
    return Boolean(member(v) && key(v) === "isLoading" && rooted(v.object, "queries"));
  };
  return visit(root) ? refs : /* @__PURE__ */ new Set();
}
function requiredMutationGuardWarnings(source, query, action, components) {
  const inputs = inputRefs(query.options);
  const guarded = inputRefs([source.properties?.disabledState, action.runOnlyIf]);
  const missing = components.filter((c) => c.name && inputs.has(c.name) && !guarded.has(c.name) && ["TextInput", "TextArea", "NumberInput", "CurrencyInput", "DatePickerV2"].includes(c.type ?? "") && [true, "true", "{{true}}"].includes(unwrap(c.validation?.mandatory)));
  const warnings = missing.length ? [`Button "${source.name ?? source.id}" directly runs mutation "${query.name ?? query.id}" using required inputs ${missing.map((c) => `"${c.name}"`).join(", ")}, but no field validation is visible in disabledState or runOnlyIf. A required marker alone does not stop this query. Validate before writing (including whitespace-only text), or route through a validating Form/RunJS success chain. Preserve zero and false; keep database constraints authoritative. This advisory does not prove arbitrary guards or server validation.`] : [];
  const disabledRefs = inputRefs(source.properties?.disabledState), actionRefs = inputRefs(action.runOnlyIf);
  const disabledTruthy = truthyOnlyRequiredText(source.properties?.disabledState, true);
  const actionTruthy = truthyOnlyRequiredText(action.runOnlyIf, false);
  const weak = components.filter((c) => c.name && inputs.has(c.name) && ["TextInput", "TextArea"].includes(c.type ?? "") && (disabledTruthy.has(c.name) || actionTruthy.has(c.name)) && (!disabledRefs.has(c.name) || disabledTruthy.has(c.name)) && (!actionRefs.has(c.name) || actionTruthy.has(c.name)));
  if (weak.length)
    warnings.push(`Button "${source.name ?? source.id}" checks text ${weak.map((c) => `"${c.name}"`).join(", ")} using only truthiness. Whitespace-only text can pass this guard. If blank text is invalid, trim before checking length (and validate before writing); do not apply truthiness validation to numbers or booleans.`);
  return warnings;
}
function unconditional(action) {
  if (action.disabled)
    return false;
  const guard = action.runOnlyIf;
  return !guard || guard === true || typeof guard === "string" && /^(?:true|\{\{\s*true\s*\}\})$/.test(guard.trim());
}
function queryEventCycleErrors(summary, additions, persisted) {
  const names = new Map(summary.queries.map((q) => [q.id, q.name ?? q.id]));
  const resolve = (value) => {
    if (typeof value !== "string")
      return void 0;
    if (names.has(value))
      return value;
    const matches = summary.queries.filter((q) => q.name === value);
    return matches.length === 1 ? matches[0].id : void 0;
  };
  const edge = (event) => {
    if (event.sourceType !== "data_query" || !names.has(event.sourceId) || event.action.actionId !== "run-query" || !unconditional(event.action))
      return void 0;
    const target = resolve(event.action.queryId);
    return target ? [event.sourceId, target] : void 0;
  };
  const graph = /* @__PURE__ */ new Map();
  for (const event of [...persisted, ...additions]) {
    if (event.trigger !== "onDataQuerySuccess")
      continue;
    const pair = edge(event);
    if (!pair)
      continue;
    const targets = graph.get(pair[0]) ?? /* @__PURE__ */ new Set();
    targets.add(pair[1]);
    graph.set(pair[0], targets);
  }
  const reaches = (start, end) => {
    const queue = [start], visited = /* @__PURE__ */ new Set();
    while (queue.length) {
      const current = queue.pop();
      if (current === end)
        return true;
      if (visited.has(current))
        continue;
      visited.add(current);
      for (const next of graph.get(current) ?? [])
        queue.push(next);
    }
    return false;
  };
  const errors = [];
  for (const event of additions) {
    const pair = edge(event);
    if (!pair)
      continue;
    const [source, target] = pair;
    const successCycle = event.trigger === "onDataQuerySuccess" && reaches(target, source);
    const failureSelfRetry = event.trigger === "onDataQueryFailure" && source === target;
    if (successCycle || failureSelfRetry)
      errors.push(`Query "${names.get(source)}" -> "${names.get(target)}" creates an unconditional query ${failureSelfRetry ? "failure retry" : "success cycle"}. This can repeat queries and writes after one click. Refresh a separate read query with no return edge, or use an explicit bounded retry/termination guard.`);
  }
  return [...new Set(errors)];
}
var ACTION_IDS = /* @__PURE__ */ new Set([
  "run-query",
  "switch-page",
  "show-alert",
  "show-modal",
  "close-modal",
  "set-custom-variable",
  "unset-custom-variable",
  "set-page-variable",
  "set-table-page",
  "copy-to-clipboard",
  "generate-file",
  "open-webpage",
  "go-to-app",
  "logout",
  "control-component",
  "set-localstorage-value",
  "scroll-component-into-view"
]);
function propVal(properties, key2) {
  const value = properties?.[key2];
  return value && typeof value === "object" && "value" in value ? value.value : value;
}
function isFalseBinding(value) {
  return value === false || value === "false" || value === "{{false}}";
}
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}
function navigationItemRef(source, ref) {
  let unknown = false;
  let found = false;
  let group = false;
  const visit = (items) => {
    if (typeof items === "string" && items.includes("{{")) {
      unknown = true;
      return;
    }
    if (!Array.isArray(items)) {
      if (items == null)
        unknown = true;
      return;
    }
    for (const item of items) {
      if (!isRecord(item))
        continue;
      if (item.id === ref) {
        if (item.isGroup)
          group = true;
        else
          found = true;
      }
      if (typeof item.id === "string" && item.id.includes("{{"))
        unknown = true;
      if (item.isGroup)
        visit(item.children ?? []);
    }
  };
  visit(propVal(source.properties, "menuItems"));
  return group ? "invalid" : found ? "valid" : unknown ? "unknown" : "invalid";
}
function effectiveRef(event) {
  return Object.prototype.hasOwnProperty.call(event.action, "ref") ? event.action.ref : event.ref;
}
function validateTableColumnRef(source, ref) {
  if (!ref)
    return 'Table Button-column events require ref "<column key or name>::<button id>".';
  const separator = ref.lastIndexOf("::");
  if (separator <= 0 || separator === ref.length - 2)
    return `Table Button-column ref "${ref}" is malformed.`;
  const columnRef = ref.slice(0, separator);
  const buttonId = ref.slice(separator + 2);
  const columns = propVal(source.properties, "columns");
  if (!Array.isArray(columns))
    return `Table "${source.name ?? source.id}" has no explicit columns array for ref "${ref}".`;
  const column = columns.find((candidate) => {
    const item = candidate;
    return item?.key === columnRef || item?.name === columnRef;
  });
  if (!column || column.columnType !== "button") {
    return `Table "${source.name ?? source.id}" has no Button column keyed/named "${columnRef}".`;
  }
  if (!Array.isArray(column.buttons) || !column.buttons.some((button) => button?.id === buttonId)) {
    return `Table Button column "${columnRef}" has no button id "${buttonId}".`;
  }
  return void 0;
}
var MUTATION_OPERATIONS = /* @__PURE__ */ new Set([
  "create_row",
  "update_row",
  "update_rows",
  "upsert_rows",
  "delete_row",
  "delete_rows",
  "bulk_insert",
  "bulk_update_pkey",
  "bulk_upsert_pkey",
  "bulk_update_with_primary_key",
  "bulk_upsert_with_primary_key"
]);
function isMutationQuery(query) {
  const options = query.options ?? {};
  const operation = typeof options.operation === "string" ? options.operation.toLowerCase() : void 0;
  if (operation && MUTATION_OPERATIONS.has(operation))
    return true;
  const sqlExecution = options.sql_execution;
  const sql = typeof options.query === "string" ? options.query : typeof options.sql === "string" ? options.sql : typeof sqlExecution?.sqlQuery === "string" ? sqlExecution.sqlQuery : void 0;
  return typeof sql === "string" && /^\s*(insert|update|delete|merge|upsert|replace)\b/i.test(sql);
}
function validateEvents(summary, events, options = {}) {
  const errors = [];
  const warnings = [];
  const components = new Map(summary.pages.flatMap((page) => page.components).map((component) => [component.id, component]));
  const queries = new Set(summary.queries.map((query) => query.id));
  const queryById = new Map(summary.queries.map((query) => [query.id, query]));
  const pages = new Set(summary.pages.map((page) => page.id));
  const pageOfComponent = new Map(summary.pages.flatMap((page) => page.components.map((c) => [c.id, page.id])));
  const pageName = new Map(summary.pages.map((page) => [page.id, page.name ?? page.handle ?? page.id]));
  const queryTriggerPages = /* @__PURE__ */ new Map();
  const noteTrigger = (queryId, pageId) => {
    if (!queryId)
      return;
    const set = queryTriggerPages.get(queryId) ?? /* @__PURE__ */ new Set();
    set.add(pageId ?? "*");
    queryTriggerPages.set(queryId, set);
  };
  for (const query of summary.queries) {
    const opts = query.options && typeof query.options === "object" ? query.options : {};
    const onLoad = opts.runOnPageLoad;
    const raw = onLoad && typeof onLoad === "object" ? onLoad.value : onLoad;
    if (raw === true || String(raw ?? "").replace(/[{}\s]/g, "").toLowerCase() === "true")
      noteTrigger(query.id, void 0);
  }
  for (const persisted of summary.events ?? []) {
    const payload = persisted.event && typeof persisted.event === "object" ? persisted.event : void 0;
    if (!payload || payload.actionId !== "run-query")
      continue;
    const queryId = String(payload.queryId ?? "");
    if (persisted.target === "page")
      noteTrigger(queryId, persisted.sourceId);
    else if (persisted.target === "component" && persisted.sourceId)
      noteTrigger(queryId, pageOfComponent.get(persisted.sourceId));
  }
  for (const event of events) {
    if (event.action?.actionId !== "run-query")
      continue;
    const queryId = String(event.action.queryId ?? "");
    if (event.sourceType === "page")
      noteTrigger(queryId, event.sourceId);
    else if (event.sourceType === "component" || event.sourceType === "table_column")
      noteTrigger(queryId, pageOfComponent.get(event.sourceId));
  }
  const pageScopedTarget = (action) => {
    const id = action.actionId;
    if (id === "set-table-page")
      return typeof action.table === "string" ? action.table : void 0;
    if (id === "control-component" || id === "scroll-component-into-view")
      return typeof action.componentId === "string" ? action.componentId : void 0;
    if (id === "show-modal" || id === "close-modal")
      return typeof action.modal === "string" ? action.modal : void 0;
    return void 0;
  };
  events.forEach((event, index) => {
    const label2 = event.name ? `Event "${event.name}"` : `Event[${index}]`;
    errors.push(...lintComponentStateBindings(event.action, [...components.values()], label2));
    if (event.sourceType === "component") {
      const source = components.get(event.sourceId);
      for (const ref of new Set([event.ref, event.action.ref].filter((ref2) => ref2 != null && ref2 !== ""))) {
        if (source?.type !== "Navigation" || event.trigger !== "onClick") {
          (options.savedRefs?.has(event) ? warnings : errors).push(`${label2}: ordinary component events cannot use ref; use name to label the handler. Only Navigation onClick item refs and Table Button-column refs have component sub-element scopes.`);
        } else if (!nonEmptyString(ref) || ref.includes("{{")) {
          errors.push(`${label2}: Navigation onClick ref must be a literal non-empty item id.`);
        } else {
          const membership = navigationItemRef(source, ref);
          if (membership === "invalid")
            errors.push(`${label2}: Navigation ref "${ref}" does not identify a non-group menu item.`);
          if (membership === "unknown")
            warnings.push(`${label2}: Navigation ref "${ref}" membership cannot be verified because menuItems are unresolved/dynamic. Verify the runtime item id; no item membership was inferred.`);
        }
      }
      if (!source)
        errors.push(`${label2}: component source "${event.sourceId}" does not exist.`);
      else if (source.type) {
        const schema = getComponentSchema(source.type);
        const validTriggers = schema?.events?.map((item) => item.id) ?? [];
        if (schema && !validTriggers.includes(event.trigger)) {
          const renamed = retiredUi2Name(source.type, "events", event.trigger);
          errors.push(renamed ? `${label2}: ${source.type} event "${event.trigger}" was renamed "${renamed}"; use trigger "${renamed}".` : `${label2}: trigger "${event.trigger}" is not valid for ${source.type}. Valid triggers: ${validTriggers.join(", ") || "none"}.`);
        }
        if (source.type === "Kanban" && event.trigger === "onCardSelected" && isFalseBinding(propVal(source.properties, "openModalOnCardClick"))) {
          errors.push(`${label2}: Kanban onCardSelected cannot fire while openModalOnCardClick is false; ToolJet returns before it sets lastSelectedCard or fires the event. Enable the native card modal AND populate it with children parented to the Kanban using slot_name:"modal", or remove this handler and use a separate supported detail flow.`);
        }
      }
    } else if (event.sourceType === "data_query") {
      if (!queries.has(event.sourceId))
        errors.push(`${label2}: query source "${event.sourceId}" does not exist.`);
      if (!["onDataQuerySuccess", "onDataQueryFailure"].includes(event.trigger)) {
        errors.push(`${label2}: query trigger must be onDataQuerySuccess or onDataQueryFailure, not "${event.trigger}".`);
      }
    } else if (event.sourceType === "page") {
      if (!pages.has(event.sourceId))
        errors.push(`${label2}: page source "${event.sourceId}" does not exist.`);
      if (event.trigger !== "onPageLoad")
        errors.push(`${label2}: page trigger must be onPageLoad, not "${event.trigger}".`);
    } else if (event.sourceType === "table_column") {
      const source = components.get(event.sourceId);
      if (!source)
        errors.push(`${label2}: Table source "${event.sourceId}" does not exist.`);
      else if (source.type !== "Table")
        errors.push(`${label2}: table_column source must be a Table, not ${source.type ?? "unknown"}.`);
      else {
        if (event.trigger !== "onClick")
          errors.push(`${label2}: Table Button-column trigger must be onClick.`);
        const refError = validateTableColumnRef(source, event.ref);
        if (refError)
          errors.push(`${label2}: ${refError}`);
      }
    } else if (event.sourceType === "table_action") {
      errors.push(`${label2}: deprecated table_action handlers are not authored reliably. Use a columnType:"button" column with source_type:"table_column".`);
    }
    const actionId = event.action.actionId;
    if (typeof actionId !== "string" || !ACTION_IDS.has(actionId)) {
      errors.push(`${label2}: unknown actionId "${String(actionId)}"; ToolJet silently ignores invalid action ids.`);
      return;
    }
    const targetId = pageScopedTarget(event.action);
    const targetPage = targetId ? pageOfComponent.get(targetId) : void 0;
    if (targetId && targetPage) {
      const targetLabel = `${components.get(targetId)?.type ?? "component"} "${components.get(targetId)?.name ?? targetId}" on page "${pageName.get(targetPage)}"`;
      const sourcePage = event.sourceType === "page" ? event.sourceId : event.sourceType === "component" || event.sourceType === "table_column" ? pageOfComponent.get(event.sourceId) : void 0;
      if (sourcePage && sourcePage !== targetPage) {
        errors.push(`${label2}: ${actionId} targets ${targetLabel} from page "${pageName.get(sourcePage)}". A page-scoped action only reaches components on the page that is open; on another page the target is not mounted and the action fails at runtime. Put this handler on page "${pageName.get(targetPage)}" (its onPageLoad, or a component there), or drop it: switch-page mounts that page fresh.`);
      } else if (event.sourceType === "data_query") {
        const triggerPages = queryTriggerPages.get(event.sourceId);
        const elsewhere = triggerPages ? [...triggerPages].filter((page) => page !== targetPage) : [];
        if (elsewhere.length) {
          const where = elsewhere.includes("*") ? "on every page load (runOnPageLoad)" : `from page "${elsewhere.map((p) => pageName.get(p) ?? p).join('", "')}"`;
          errors.push(`${label2}: ${actionId} targets ${targetLabel}, but query "${queryById.get(event.sourceId)?.name ?? event.sourceId}" runs ${where}, where that component is not mounted, so the success handler fails at runtime. Move the action to page "${pageName.get(targetPage)}" (its onPageLoad, or the filter's own event there), or run the query only from that page.`);
        }
      }
    }
    if (actionId === "run-query") {
      let queryId = event.action.queryId;
      if (typeof queryId === "string" && !queries.has(queryId)) {
        const resolution = resolveRef(summary.queries, queryId, "Query", "in this app");
        if (resolution.ok) {
          if (resolution.warning)
            warnings.push(`${label2}: ${resolution.warning}`);
          queryId = resolution.target.id;
          event.action.queryId = queryId;
        }
      }
      if (typeof queryId !== "string" || !queries.has(queryId)) {
        const available = summary.queries.map((q) => `${q.name ?? "(unnamed)"}=${q.id}`).join(", ");
        errors.push(`${label2}: no query with id or name "${String(queryId)}" in this app. Do not re-read \u2014 the app currently has: ${available || "(no queries)"}.`);
      } else if (event.sourceType === "component" && event.trigger === "onClick") {
        const source = components.get(event.sourceId);
        const query = queryById.get(queryId);
        if (source?.type === "Button" && query && isMutationQuery(query)) {
          warnings.push(...requiredMutationGuardWarnings(source, query, event.action, [...components.values()]));
          const disabled = propVal(source.properties, "disabledState");
          const guarded = typeof disabled === "string" && disabled.includes("{{") && /isloading/i.test(disabled);
          if (!guarded) {
            warnings.push(`Button "${source.name ?? source.id}" runs the mutation query "${query.name ?? queryId}" on click but its disabledState does not gate on the query's loading state, so it can be double-submitted. Set disabledState to {{queries.${query.name ?? queryId}.isLoading}}.`);
          }
        }
      }
    }
    if (actionId === "switch-page") {
      const pageId = event.action.pageId;
      if (typeof pageId !== "string" || !pages.has(pageId)) {
        errors.push(`${label2}: switch-page target "${String(pageId)}" does not exist.`);
      }
    }
    if (["show-modal", "close-modal"].includes(actionId)) {
      const modal = event.action.modal;
      const target = typeof modal === "string" ? components.get(modal) : void 0;
      if (!target) {
        errors.push(`${label2}: ${actionId} modal target "${String(modal)}" does not exist.`);
      } else if (target.type !== "Modal" && !isModalV2Type(target.type)) {
        errors.push(`${label2}: ${actionId} target must be a Modal, ModalV2 or ShadDialog, not ${target.type ?? "unknown"} "${target.name ?? target.id}".`);
      }
    }
    if (actionId === "control-component") {
      const componentId = event.action.componentId;
      const target = typeof componentId === "string" ? components.get(componentId) : void 0;
      if (!target) {
        errors.push(`${label2}: control-component target "${String(componentId)}" does not exist.`);
      } else {
        const handle = event.action.componentSpecificActionHandle;
        const schema = target.type ? getComponentSchema(target.type) : null;
        const componentAction = typeof handle === "string" ? schema?.actions?.find((candidate) => candidate.handle === handle) : void 0;
        if (!nonEmptyString(handle)) {
          errors.push(`${label2}: control-component requires componentSpecificActionHandle.`);
        } else if (!componentAction) {
          const renamed = retiredUi2Name(target.type, "actions", handle);
          errors.push(renamed ? `${label2}: ${target.type} action "${handle}" was renamed "${renamed}"; use componentSpecificActionHandle "${renamed}".` : `${label2}: control-component action "${handle}" is not valid for ${target.type ?? "unknown"} "${target.name ?? target.id}". Valid actions: ${schema?.actions?.map((candidate) => candidate.handle).join(", ") || "none"}.`);
        } else {
          const params = event.action.componentSpecificActionParams;
          if (params !== void 0 && !Array.isArray(params)) {
            errors.push(`${label2}: componentSpecificActionParams must be an array.`);
          } else if (Array.isArray(params)) {
            const supplied = new Set(params.flatMap((param) => isRecord(param) && nonEmptyString(param.handle) ? [param.handle] : []));
            if (params.some((param) => !isRecord(param) || !nonEmptyString(param.handle))) {
              errors.push(`${label2}: every componentSpecificActionParams entry requires a string handle.`);
            }
            const requiredHandles = (componentAction.params ?? []).flatMap((param) => nonEmptyString(param.handle) ? [param.handle] : []);
            const missing = requiredHandles.filter((required) => !supplied.has(required));
            if (missing.length) {
              errors.push(`${label2}: control-component action "${handle}" is missing parameter handles: ${missing.join(", ")}.`);
            }
          } else if ((componentAction.params?.length ?? 0) > 0) {
            errors.push(`${label2}: control-component action "${handle}" requires componentSpecificActionParams for ${componentAction.params.map((param) => String(param.handle)).join(", ")}.`);
          }
        }
      }
    }
    if (actionId === "scroll-component-into-view") {
      const componentId = event.action.componentId;
      if (typeof componentId !== "string" || !components.has(componentId)) {
        errors.push(`${label2}: scroll-component-into-view target "${String(componentId)}" does not exist.`);
      }
    }
    if (actionId === "show-alert") {
      if (!nonEmptyString(event.action.message))
        errors.push(`${label2}: show-alert requires a non-empty message.`);
      if (!["success", "info", "warning", "error"].includes(String(event.action.alertType))) {
        errors.push(`${label2}: show-alert alertType must be success, info, warning, or error.`);
      }
    }
    if (["set-custom-variable", "set-page-variable", "set-localstorage-value"].includes(actionId)) {
      if (!nonEmptyString(event.action.key))
        errors.push(`${label2}: ${actionId} requires a non-empty key.`);
      if (!Object.prototype.hasOwnProperty.call(event.action, "value"))
        errors.push(`${label2}: ${actionId} requires value.`);
    }
    if (actionId === "unset-custom-variable" && !nonEmptyString(event.action.key)) {
      errors.push(`${label2}: unset-custom-variable requires a non-empty key.`);
    }
    if (actionId === "open-webpage" && !nonEmptyString(event.action.url)) {
      errors.push(`${label2}: open-webpage requires a non-empty url.`);
    }
    if (actionId === "copy-to-clipboard" && !Object.prototype.hasOwnProperty.call(event.action, "contentToCopy")) {
      errors.push(`${label2}: copy-to-clipboard requires contentToCopy.`);
    }
    if (actionId === "set-table-page") {
      const tableId = event.action.table;
      const table = typeof tableId === "string" ? components.get(tableId) : void 0;
      if (!table) {
        errors.push(`${label2}: set-table-page Table target "${String(tableId)}" does not exist.`);
      } else if (table.type !== "Table") {
        errors.push(`${label2}: set-table-page target must be a Table, not ${table.type ?? "unknown"}.`);
      }
      const pageIndex = event.action.pageIndex;
      if (!["string", "number"].includes(typeof pageIndex) || String(pageIndex).trim() === "") {
        errors.push(`${label2}: set-table-page requires a numeric value or binding in pageIndex.`);
      }
    }
    if (actionId === "generate-file") {
      const format = ["fileType", "type", "format", "extension"].map((key2) => event.action[key2]).find((value) => typeof value === "string");
      if (format && /\bpdf\b/i.test(format)) {
        warnings.push(`${label2}: generate-file PDF is a pass-through and expects pre-formed PDF bytes; it does not convert text/HTML/data into a PDF. Use CSV/plaintext, or supply and browser-verify real PDF bytes.`);
      }
    }
  });
  const chainKey = (event) => [event.sourceType, event.sourceId, event.ref ?? "", event.trigger].join("\0");
  const touchedChains = new Set(events.map(chainKey));
  const chains = /* @__PURE__ */ new Map();
  for (const persisted of options.includePersistedChains === false ? [] : summary.events) {
    const raw = isRecord(persisted.event) ? persisted.event : void 0;
    const sourceType = persisted.target;
    const trigger = raw?.eventId;
    if (!raw || !persisted.sourceId || !sourceType || !nonEmptyString(trigger))
      continue;
    const event = {
      sourceId: persisted.sourceId,
      sourceType,
      ref: nonEmptyString(raw.ref) ? raw.ref : void 0,
      trigger,
      action: raw,
      name: persisted.name
    };
    const key2 = chainKey(event);
    if (!touchedChains.has(key2))
      continue;
    const chain = chains.get(key2) ?? [];
    chain.push({ event, index: persisted.index ?? 0, persisted: true });
    chains.set(key2, chain);
  }
  events.forEach((event, index) => {
    const key2 = chainKey(event);
    const chain = chains.get(key2) ?? [];
    const lastPersistedIndex = chain.reduce((maximum, item) => item.persisted ? Math.max(maximum, item.index) : maximum, -1);
    chain.push({ event, index: lastPersistedIndex + index + 1, persisted: false });
    chains.set(key2, chain);
  });
  for (const chain of chains.values()) {
    chain.sort((left, right) => left.index - right.index || Number(right.persisted) - Number(left.persisted));
    chain.forEach(({ event }, index) => {
      if (event.action.actionId !== "control-component" || !["selectOption", "selectOptions", "setText", "setValue"].includes(String(event.action.componentSpecificActionHandle)))
        return;
      let child = components.get(String(event.action.componentId));
      const visited = /* @__PURE__ */ new Set();
      while (child?.parent && !visited.has(child.id)) {
        visited.add(child.id);
        const parent = components.get(decodeComponentParent(child.parent).parentId);
        if (!parent)
          break;
        if (isModalV2Type(parent.type) && chain.slice(index + 1).some(({ event: later2 }) => later2.action.actionId === "show-modal" && later2.action.modal === parent.id)) {
          errors.push(`Event "${event.name ?? index}": prefill targets a child of ${parent.type} "${parent.name ?? parent.id}" before show-modal. Closed modal children are not mounted; these values can be lost. Bind input defaults to the selected record, or initialize after the modal opens.`);
          break;
        }
        child = parent;
      }
    });
    const navigationIndex = chain.findIndex(({ event }) => event.action.actionId === "switch-page");
    if (navigationIndex === -1 || navigationIndex === chain.length - 1)
      continue;
    const navigation = chain[navigationIndex];
    const afterNavigation = chain.slice(navigationIndex + 1);
    if (options.navigationMovedLast && navigation.persisted && afterNavigation.every((item) => !item.persisted && item.event.action.actionId !== "switch-page"))
      continue;
    const later = chain.slice(navigationIndex + 1).map(({ event }) => String(event.action.actionId)).join(", ");
    const label2 = navigation.event.name ? `${navigation.persisted ? "Persisted event" : "Event"} "${navigation.event.name}"` : `${navigation.persisted ? "Persisted event" : "Event"}[${navigation.index}]`;
    errors.push(`${label2}: switch-page must be the LAST handler for the same source and trigger; ToolJet does not run later handlers (${later}). Put state updates and run-query actions before navigation.`);
  }
  errors.push(...queryEventCycleErrors(summary, events, options.includePersistedChains === false ? [] : persistedEventSpecs(summary)));
  const persistedMode = options.includePersistedChains === false;
  const isNavigation = (sourceType, sourceId, trigger) => sourceType === "component" && components.get(sourceId)?.type === "Navigation" && trigger === "onClick";
  const runKey = (sourceType, sourceId, trigger, queryId) => JSON.stringify([sourceType, sourceId, trigger, queryId]);
  const runScope = (sourceType, sourceId, trigger, ref) => sourceType === "table_column" || isNavigation(sourceType, sourceId, trigger) ? ref || null : null;
  const overlaps = (left, right, navigation) => left === right || navigation && (left === null || right === null);
  const payloadKey = (payload) => JSON.stringify(Object.keys(payload).filter((k) => k !== "index" && k !== "name").sort().map((k) => [k, payload[k]]));
  const heldRuns = /* @__PURE__ */ new Map();
  if (!persistedMode) {
    for (const held of summary.events ?? []) {
      const payload = held.event && typeof held.event === "object" ? held.event : void 0;
      if (!payload || payload.actionId !== "run-query" || !held.sourceId)
        continue;
      if (held.target !== "component" && held.target !== "table_column")
        continue;
      const key2 = runKey(held.target, held.sourceId, payload.eventId, payload.queryId);
      const scope = runScope(held.target, held.sourceId, payload.eventId, payload.ref);
      heldRuns.set(key2, [...heldRuns.get(key2) ?? [], { id: held.id, payload: payloadKey(payload), scope }]);
    }
  }
  const plannedRuns = /* @__PURE__ */ new Map();
  for (const event of events) {
    if (event.action?.actionId !== "run-query")
      continue;
    if (event.sourceType !== "component" && event.sourceType !== "table_column")
      continue;
    const key2 = runKey(event.sourceType, event.sourceId, event.trigger, event.action.queryId);
    const scope = runScope(event.sourceType, event.sourceId, event.trigger, effectiveRef(event));
    const navigation = isNavigation(event.sourceType, event.sourceId, event.trigger);
    const sourceName = components.get(event.sourceId)?.name ?? event.sourceId;
    const queryName = queryById.get(String(event.action.queryId ?? ""))?.name ?? String(event.action.queryName ?? event.action.queryId);
    const mine = payloadKey({ eventId: event.trigger, ...event.ref ? { ref: event.ref } : {}, ...event.action });
    const held = (heldRuns.get(key2) ?? []).filter((h) => overlaps(h.scope, scope, navigation));
    if (held.length && !held.some((h) => h.payload === mine)) {
      errors.push(`"${sourceName}" ${event.trigger} already runs query "${queryName}" (event ${held[0].id}); a second handler would run it twice on one ${event.trigger}. Change that handler with update_events, or delete it with delete_event before adding this one.`);
    } else if ((plannedRuns.get(key2) ?? []).some((previous) => overlaps(previous, scope, navigation))) {
      (persistedMode ? warnings : errors).push(`"${sourceName}" ${event.trigger} runs query "${queryName}" twice: two handlers on it run the same query, so one ${event.trigger} runs it two times. Keep one.`);
    }
    plannedRuns.set(key2, [...plannedRuns.get(key2) ?? [], scope]);
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}
var persistedEventIds = /* @__PURE__ */ new WeakMap();
function persistedEventSpecs(summary) {
  return summary.events.map((event, position) => ({ event, position })).sort((left, right) => (left.event.index ?? left.position) - (right.event.index ?? right.position)).flatMap(({ event }) => {
    if (!event.sourceId || !event.target || !event.event || typeof event.event !== "object")
      return [];
    const payload = event.event;
    if (typeof payload.eventId !== "string")
      return [];
    const { eventId, ref, ...action } = payload;
    if (event.target === "component" && ref != null && typeof ref !== "string")
      action.ref = ref;
    const spec = {
      sourceId: event.sourceId,
      sourceType: event.target,
      ...typeof ref === "string" ? { ref } : {},
      trigger: eventId,
      action,
      name: event.name
    };
    if (event.id)
      persistedEventIds.set(spec, event.id);
    return [spec];
  });
}
function navigationReorders(summary, touched, diagnostics) {
  const touchedKeys = touched ? new Set(touched.map((event) => [event.sourceType, event.sourceId, event.ref ?? "", event.trigger].join("\0"))) : void 0;
  const chains = /* @__PURE__ */ new Map();
  for (const saved of summary.events ?? []) {
    const raw = isRecord(saved.event) ? saved.event : void 0;
    if (!raw || !saved.sourceId || !nonEmptyString(raw.eventId))
      continue;
    const key2 = [saved.target, saved.sourceId, nonEmptyString(raw.ref) ? raw.ref : "", raw.eventId].join("\0");
    const chain = chains.get(key2) ?? [];
    chain.push({ id: saved.id, index: saved.index ?? 0, nav: raw.actionId === "switch-page" });
    chains.set(key2, chain);
  }
  const moves = [];
  for (const [key2, chain] of chains) {
    chain.sort((a, b) => a.index - b.index);
    const navs = chain.filter((item) => item.nav);
    if (!navs.length || chain.slice(-navs.length).every((item) => item.nav))
      continue;
    if (touchedKeys && !touchedKeys.has(key2)) {
      const [, sourceId, ref, trigger] = key2.split("\0");
      diagnostics?.push(`The saved ${trigger} chain of "${sourceId}"${ref ? ` (${ref})` : ""} has a page switch before other handlers, so those never run; this phase did not touch it, so it was left as it is.`);
      continue;
    }
    let next = Math.max(...chain.map((item) => item.index)) + 1;
    for (const nav of navs)
      moves.push({ eventId: nav.id, index: next++ });
  }
  return moves;
}
function prepareQueryOptionsForWrite(kind, raw, subject) {
  const prefix = subject ? `${subject}: ` : "";
  const line = (text3) => subject ? `${prefix}${text3}` : text3.charAt(0).toUpperCase() + text3.slice(1);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { options: raw, errors: [line("options must be an object.")], warnings: [] };
  }
  const toggled = normalizeQueryToggles(raw);
  const warnings = [];
  const rewrite = toggleRewriteWarning(raw, toggled);
  if (rewrite)
    warnings.push(`${prefix}${rewrite}`);
  if (!kind) {
    return { options: toggled, errors: issueMessages(queryToggleIssues(toggled), subject), warnings };
  }
  const options = normalizeQueryOptions(kind, toggled);
  if (options !== toggled) {
    warnings.push(line(kind === "workflows" ? "normalized legacy workflow selectors to workflowId/workflowVersionId." : kind === "mongodb" ? "serialized MongoDB document fields to the JSON text expected by the plugin." : `rewrote the ${String(options.operation)} column map to ToolJet's {index: {column, value}} shape; the flat {column: value} form sends an empty body and fails at runtime.`));
  }
  const validation = validateQueryOptions(kind, options);
  warnings.push(...issueMessages(validation.warnings, subject));
  return { options, errors: issueMessages(validation.errors, subject), warnings, validation };
}
function expandQueryLifecycles(summary, lifecycles) {
  const queries = new Map(summary.queries.map((query) => [query.id, query]));
  const components = new Map(summary.pages.flatMap((page) => page.components).map((component) => [component.id, component]));
  const warnings = [];
  const events = [];
  const seenSources = /* @__PURE__ */ new Set();
  for (const lifecycle of lifecycles) {
    const query = queries.get(lifecycle.queryId);
    if (!query)
      throw new Error(`Query lifecycle source "${lifecycle.queryId}" does not exist.`);
    if (seenSources.has(lifecycle.queryId)) {
      throw new Error(`Query "${query.name ?? lifecycle.queryId}" has more than one lifecycle declaration in this batch.`);
    }
    seenSources.add(lifecycle.queryId);
    const sourceName = query.name ?? lifecycle.queryId;
    const refreshIds = unique(lifecycle.refreshQueryIds ?? [], `refresh query`, sourceName, warnings);
    if (refreshIds.includes(lifecycle.queryId)) {
      throw new Error(`Query "${sourceName}" cannot refresh itself after success: this repeats the query indefinitely, including any writes. Refresh a separate read query instead.`);
    }
    const clearIds = unique(lifecycle.clearComponentIds ?? [], `clear component`, sourceName, warnings);
    (lifecycle.beforeRefreshActions ?? []).forEach((action, index) => {
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQuerySuccess",
        action,
        name: `${sourceName} before refresh action ${index + 1}`
      });
    });
    for (const queryId of refreshIds) {
      const refresh = queries.get(queryId);
      if (!refresh)
        throw new Error(`Query "${sourceName}" lifecycle refresh target "${queryId}" does not exist.`);
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQuerySuccess",
        action: { actionId: "run-query", queryId, queryName: refresh.name ?? queryId },
        name: `Refresh ${refresh.name ?? queryId} after ${sourceName}`
      });
    }
    (lifecycle.successActions ?? []).forEach((action, index) => {
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQuerySuccess",
        action,
        name: `${sourceName} success action ${index + 1}`
      });
    });
    if (lifecycle.closeModalId) {
      const modal = components.get(lifecycle.closeModalId);
      if (!modal)
        throw new Error(`Query "${sourceName}" lifecycle modal "${lifecycle.closeModalId}" does not exist.`);
      if (modal.type !== "Modal" && !isModalV2Type(modal.type)) {
        throw new Error(`Query "${sourceName}" lifecycle close target "${modal.name ?? modal.id}" is ${modal.type ?? "unknown"}, not a Modal.`);
      }
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQuerySuccess",
        action: { actionId: "close-modal", modal: lifecycle.closeModalId },
        name: `Close ${modal.name ?? modal.id} after ${sourceName}`
      });
    }
    for (const componentId of clearIds) {
      const component = components.get(componentId);
      if (!component)
        throw new Error(`Query "${sourceName}" lifecycle clear target "${componentId}" does not exist.`);
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQuerySuccess",
        action: {
          actionId: "control-component",
          componentId,
          componentSpecificActionHandle: "clear",
          componentSpecificActionParams: []
        },
        name: `Clear ${component.name ?? componentId} after ${sourceName}`
      });
    }
    if (lifecycle.successAlert) {
      events.push(alertEvent(lifecycle.queryId, sourceName, "onDataQuerySuccess", lifecycle.successAlert, "success"));
    }
    (lifecycle.failureActions ?? []).forEach((action, index) => {
      events.push({
        sourceId: lifecycle.queryId,
        sourceType: "data_query",
        trigger: "onDataQueryFailure",
        action,
        name: `${sourceName} failure action ${index + 1}`
      });
    });
    if (lifecycle.failureAlert) {
      events.push(alertEvent(lifecycle.queryId, sourceName, "onDataQueryFailure", lifecycle.failureAlert, "error"));
    }
  }
  return { events, warnings };
}
function alertEvent(queryId, queryName, trigger, alert, defaultType) {
  return {
    sourceId: queryId,
    sourceType: "data_query",
    trigger,
    action: { actionId: "show-alert", message: alert.message, alertType: alert.alertType ?? defaultType },
    name: trigger === "onDataQuerySuccess" ? `Confirm ${queryName}` : `${queryName} failed`
  };
}
function unique(values, label2, sourceName, warnings) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const value of values) {
    if (seen.has(value)) {
      warnings.push(`Query "${sourceName}" lifecycle listed ${label2} "${value}" more than once; duplicate ignored.`);
      continue;
    }
    seen.add(value);
    result.push(value);
  }
  return result;
}
function invalidPlannedGeneratedPrimaryKeySeeds(columns, rows) {
  const primaryKeys = columns.some((column) => column.primaryKey) ? columns.filter((column) => column.primaryKey) : [{ name: "id", type: "serial", primaryKey: true }];
  const errors = [];
  for (const column of primaryKeys) {
    if (normalizeType(column.type) !== "serial" && !/^nextval\(/i.test(String(column.defaultValue ?? "").trim()))
      continue;
    const supplied = rows.flatMap((row, index) => column.name in row ? [index + 1] : []);
    if (supplied.length) {
      errors.push(`Omit generated primary key "${column.name}" from seed row(s) ${supplied.slice(0, 12).join(", ")}${supplied.length > 12 ? ` and ${supplied.length - 12} more` : ""}. ToolJet allocates it from the table sequence; explicit keys can collide or desynchronize future inserts. No seed values were removed or rewritten.`);
    }
  }
  return errors;
}
var MIN_ROWS = 6;
var METRIC = /(progress|complet|percent|pct|score|rating|health|satisfaction|nps|readiness|utili[sz]ation|occupancy|amount|price|cost|total|revenue|balance|spend|budget|salary|value|hours|minutes|duration|days|stock|quantity|qty|count|tickets|visits|sales|margin|rate)/i;
var NOT_METRIC = /(^id$|_id$|^id_|uuid|key$|^sort|order$|position|rank|index|^year$|^is_|^has_|date|_at$|zip|phone|code$)/i;
var MEASURED = /(progress|complet|percent|pct|score|health|satisfaction|nps|readiness|utili[sz]ation|occupancy)/i;
var asNumber = (value) => {
  if (typeof value === "number" && Number.isFinite(value))
    return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()))
    return Number(value);
  return void 0;
};
function lintUniformSeedMetrics(tableName, rows) {
  if (rows.length < MIN_ROWS)
    return [];
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const warnings = [];
  for (const column of columns) {
    if (!METRIC.test(column) || NOT_METRIC.test(column))
      continue;
    const values = rows.map((row) => asNumber(row[column]));
    const present = values.filter((v) => v !== void 0);
    if (present.length < MIN_ROWS || present.length < rows.length * 0.8)
      continue;
    const distinct = new Set(present);
    if (distinct.size === 1) {
      warnings.push(`Seed data for table "${tableName}": column "${column}" is ${present[0]} in all ${present.length} rows, so every record shows the same figure. Vary it across rows the way real records differ.`);
      continue;
    }
    if (!MEASURED.test(column))
      continue;
    for (const by of columns) {
      if (by === column || NOT_METRIC.test(by))
        continue;
      const groups = /* @__PURE__ */ new Map();
      const sizes = /* @__PURE__ */ new Map();
      let usable = true;
      rows.forEach((row, index) => {
        const group = row[by];
        const value = values[index];
        if (typeof group !== "string" || value === void 0) {
          usable = false;
          return;
        }
        groups.set(group, (groups.get(group) ?? /* @__PURE__ */ new Set()).add(value));
        sizes.set(group, (sizes.get(group) ?? 0) + 1);
      });
      if (!usable || groups.size < 3 || groups.size > 8 || [...sizes.values()].some((n) => n < 2))
        continue;
      if ([...groups.values()].some((set) => set.size > 1))
        continue;
      const examples = [...groups.entries()].slice(0, 3).map(([group, set]) => `${group} ${[...set][0]}`).join(", ");
      warnings.push(`Seed data for table "${tableName}": column "${column}" is one value per ${by} (${examples}), so every record in a ${by} shows the same ${column}. Vary it within each ${by} the way real records differ, and compute it from the record's own data (tasks done of tasks due, for example) rather than a fixed number per stage.`);
      break;
    }
  }
  return warnings;
}
function normalizePlannedLayouts(component) {
  const warnings = [];
  const label2 = `${component.type ?? "component"} "${component.name ?? "?"}"`;
  const targets = [];
  if (component.layout)
    targets.push(["layout", component.layout]);
  if (component.layouts?.desktop)
    targets.push(["desktop", component.layouts.desktop]);
  if (component.layouts?.mobile)
    targets.push(["mobile", component.layouts.mobile]);
  if (!targets.length)
    return { component, warnings };
  const textMinimum = component.type === "Text" ? minimumTextHeight(component) : void 0;
  const schema = component.type ? getComponentSchema(component.type) : void 0;
  const compactHeight = schema?.renderingHints?.compactFormHeight ? schema?.defaultSize?.height : void 0;
  const fixed = /* @__PURE__ */ new Map();
  for (const [name, rect] of targets) {
    if (typeof rect.height !== "number")
      continue;
    if (textMinimum !== void 0 && rect.height < textMinimum) {
      fixed.set(name, { ...rect, height: textMinimum });
      warnings.push(`${label2}: raised ${name} height ${rect.height}px to ${textMinimum}px so one line of text renders.`);
    } else if (compactHeight !== void 0 && rect.height > compactHeight) {
      fixed.set(name, { ...rect, height: compactHeight });
      warnings.push(`${label2}: lowered ${name} height ${rect.height}px to the standard single-line ${compactHeight}px (oversizing does not enlarge the value text; a top label renders outside the box).`);
    }
  }
  if (!fixed.size)
    return { component, warnings };
  const next = { ...component };
  if (fixed.has("layout"))
    next.layout = fixed.get("layout");
  if (fixed.has("desktop") || fixed.has("mobile")) {
    next.layouts = {
      ...component.layouts,
      ...fixed.has("desktop") ? { desktop: fixed.get("desktop") } : {},
      ...fixed.has("mobile") ? { mobile: fixed.get("mobile") } : {}
    };
  }
  return { component: next, warnings };
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function containsExactValue(value, expected) {
  if (value === expected)
    return true;
  if (Array.isArray(value))
    return value.some((entry) => containsExactValue(entry, expected));
  if (value && typeof value === "object") {
    return Object.values(value).some((entry) => containsExactValue(entry, expected));
  }
  return false;
}
function containsNamedBinding(value, namespace, name) {
  if (typeof value === "string") {
    return new RegExp(`\\b${namespace}\\s*\\.\\s*${escapeRegExp(name)}(?:\\b|\\s*\\[)`).test(value);
  }
  if (Array.isArray(value))
    return value.some((entry) => containsNamedBinding(entry, namespace, name));
  if (value && typeof value === "object") {
    return Object.values(value).some((entry) => containsNamedBinding(entry, namespace, name));
  }
  return false;
}
var CHART_QUERY_BINDING = /^\s*\{\{\s*queries\.([A-Za-z_$][\w$]*)\.data\s*\}\}\s*$/;
function lintQueryFedCharts(components, queries) {
  const errors = [];
  for (const component of components) {
    if (component.type !== "Chart")
      continue;
    const raw = component.properties?.jsonDescription;
    const description = typeof raw === "string" ? raw : raw && typeof raw === "object" && "value" in raw ? String(raw.value ?? "") : "";
    const match = CHART_QUERY_BINDING.exec(description);
    if (!match)
      continue;
    const query = queries.find((candidate) => candidate.name === match[1] || candidate.clientRef === match[1]);
    if (!query)
      continue;
    if (query.kind !== "runjs")
      continue;
    const code = String(query.options?.code ?? "");
    const label2 = component.name ?? "Chart";
    if (!code.trim()) {
      errors.push(`Chart "${label2}" is bound to query "${query.name}", which has no JavaScript code to build the chart object.`);
      continue;
    }
    if (/textposition\s*:\s*['"]outside['"]/.test(code) && !/cliponaxis\s*:\s*false/.test(code)) {
      errors.push(`Chart "${label2}" is bound to query "${query.name}", whose bar trace places its text outside without cliponaxis:false, so the tallest bar's value label is cut in half by the plot area. Add cliponaxis:false to the trace.`);
    }
    const missing = ["data", "layout"].filter((key2) => !code.includes(key2));
    if (missing.length) {
      errors.push(`Chart "${label2}" is bound to query "${query.name}", whose code never mentions ${missing.join(", ")}: a query feeding a chart must return the whole { data: [trace], layout: { font, xaxis, yaxis, ... } } object from references/ui-layout.md. A bare array of points draws empty axes in Plotly's default font.`);
    }
  }
  return errors;
}
var QUERY_DATA_REF = /queries\.([A-Za-z_$][\w$]*)\.data\b/g;
var isStaticTrue = (value) => value === true || value === "true" || value === "{{true}}";
function lintRunjsLoadOrder(spec) {
  const errors = [];
  const warnings = [];
  const queries = spec.queries ?? [];
  const byRef = /* @__PURE__ */ new Map();
  for (const query of queries) {
    byRef.set(query.name, query);
    if (query.clientRef)
      byRef.set(query.clientRef, query);
  }
  const chained = /* @__PURE__ */ new Set();
  for (const lifecycle of spec.lifecycles ?? []) {
    for (const target of lifecycle.refreshQueryRefs ?? [])
      chained.add(`${lifecycle.queryRef}->${target}`);
  }
  for (const event of spec.events ?? []) {
    const action = event.action ?? {};
    if (event.sourceType !== "data_query" || event.trigger !== "onDataQuerySuccess" || action.actionId !== "run-query")
      continue;
    const target = String(action.target_ref ?? action.queryName ?? action.queryId ?? "");
    if (target)
      chained.add(`${event.sourceRef}->${target}`);
  }
  const keysOf = (query) => [query.name, ...query.clientRef ? [query.clientRef] : []];
  for (const query of queries) {
    if (query.kind !== "runjs")
      continue;
    const code = String(query.options?.code ?? "");
    if (!isStaticTrue(query.options?.runOnPageLoad))
      continue;
    const refs = new Set([...code.matchAll(QUERY_DATA_REF)].map((match) => match[1]));
    for (const ref of refs) {
      const source = byRef.get(ref);
      if (!source || source === query)
        continue;
      const isChained = keysOf(source).some((from) => keysOf(query).some((to) => chained.has(`${from}->${to}`)));
      if (isChained) {
        warnings.push(`Query "${query.name}" is already run from "${source.name}"'s success but also has runOnPageLoad on, so it runs twice and the first run reads queries.${ref}.data before it exists. Set runOnPageLoad to false.`);
      } else {
        errors.push(`Query "${query.name}" reads queries.${ref}.data and runs on page load, so it races "${source.name}" and reads undefined on first load (the chart or table it feeds stays empty). Set runOnPageLoad to false and run it from "${source.name}"'s success: a lifecycle { queryRef: "${source.clientRef ?? source.name}", refreshQueryRefs: ["${query.clientRef ?? query.name}"] } or an onDataQuerySuccess run-query event.`);
      }
    }
  }
  return { errors, warnings };
}
function lintCrossPageComponentReads(spec) {
  const pages = spec.pages ?? [];
  if (pages.length < 2)
    return [];
  const pageOf = /* @__PURE__ */ new Map();
  for (const page of pages) {
    for (const component of page.components ?? []) {
      if (component.name)
        pageOf.set(component.name, page.name);
      if (component.clientRef)
        pageOf.set(component.clientRef, page.name);
    }
    if (page.clientRef)
      pageOf.set(page.clientRef, page.name);
  }
  const home = pages[0].name;
  const queries = spec.queries ?? [];
  const nameOf = /* @__PURE__ */ new Map();
  for (const q of queries) {
    nameOf.set(q.name, q.name);
    if (q.clientRef)
      nameOf.set(q.clientRef, q.name);
  }
  const startup = new Set(queries.filter((q) => isStaticTrue(q.options?.runOnPageLoad)).map((q) => q.name));
  const runners = /* @__PURE__ */ new Map();
  const add = (target, entry) => {
    const name = nameOf.get(target) ?? target;
    runners.set(name, [...runners.get(name) ?? [], entry]);
  };
  for (const lifecycle of spec.lifecycles ?? []) {
    const from = nameOf.get(lifecycle.queryRef) ?? lifecycle.queryRef;
    for (const target of lifecycle.refreshQueryRefs ?? [])
      add(target, { why: `after "${from}"`, startupChain: from });
  }
  for (const event of spec.events ?? []) {
    const action = event.action ?? {};
    if (action.actionId !== "run-query")
      continue;
    const target = String(action.target_ref ?? action.queryName ?? action.queryId ?? "");
    if (!target)
      continue;
    if (event.sourceType === "data_query")
      add(target, { why: `after "${nameOf.get(event.sourceRef) ?? event.sourceRef}"`, startupChain: nameOf.get(event.sourceRef) ?? event.sourceRef });
    else if (event.sourceType === "page")
      add(target, { why: `from page "${pageOf.get(event.sourceRef) ?? event.sourceRef}"`, page: pageOf.get(event.sourceRef) ?? event.sourceRef });
    else if (event.sourceType === "component")
      add(target, { why: `from page "${pageOf.get(event.sourceRef) ?? "?"}"`, page: pageOf.get(event.sourceRef) });
  }
  const errors = [];
  for (const query of queries) {
    const text3 = JSON.stringify(query.options ?? {});
    const reads = /* @__PURE__ */ new Map();
    for (const match of text3.matchAll(/components\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g)) {
      const page2 = pageOf.get(match[1]);
      if (page2 && page2 !== home && !reads.has(match[1]))
        reads.set(match[1], `${match[1]}.${match[2]}`);
    }
    if (!reads.size)
      continue;
    const [component, read] = [...reads.entries()][0];
    const page = pageOf.get(component);
    const closed = [];
    if (startup.has(query.name))
      closed.push("at app start");
    for (const runner of runners.get(query.name) ?? []) {
      if (runner.startupChain && startup.has(runner.startupChain))
        closed.push(`${runner.why}, which runs at app start`);
      else if (runner.page && runner.page !== page)
        closed.push(runner.why);
    }
    if (!closed.length)
      continue;
    errors.push(`Query "${query.name}" reads components.${read} (on page "${page}") but runs while "${page}" may be closed: ${[...new Set(closed)].join("; ")}. Only the open page's components exist, so it throws "Cannot read properties of undefined". Read them optionally with a default (components.${read.replace(".", "?.")} ?? ...), and run the query when "${page}" opens (a page onPageLoad run-query event).`);
  }
  return errors;
}
function lintChartNumericBindings(pages, queries) {
  const warnings = [];
  const sqlByName = /* @__PURE__ */ new Map();
  for (const query of queries) {
    const sql = query.options?.query;
    if (query.name && typeof sql === "string")
      sqlByName.set(query.name, sql);
  }
  if (!sqlByName.size)
    return warnings;
  for (const page of pages) {
    for (const component of page.components) {
      if (component.type !== "Chart")
        continue;
      const properties = component.properties;
      const entry = properties?.data;
      const binding = typeof entry?.value === "string" ? entry.value : typeof entry === "string" ? entry : "";
      if (!binding.includes("{{"))
        continue;
      const yMatch = binding.match(/y\s*:\s*(?:\w+\.)?([A-Za-z_]\w*)/);
      const queryMatch = binding.match(/queries\.([A-Za-z_$][\w$]*)/);
      if (!yMatch || !queryMatch)
        continue;
      const column = yMatch[1];
      const sql = sqlByName.get(queryMatch[1]);
      if (!sql)
        continue;
      const aggregate = new RegExp(`\\b(count|sum|avg|min|max)\\s*\\([^)]*\\)\\s+as\\s+${column}\\b`, "i").test(sql);
      if (!aggregate)
        continue;
      const cast = new RegExp(`(cast\\s*\\(|::\\s*(float|numeric|decimal|int|bigint|double))`, "i").test(sql);
      const coerced = /Number\s*\(|parseFloat\s*\(|parseInt\s*\(|\+\s*r\./.test(binding);
      if (cast || coerced)
        continue;
      warnings.push(`Chart "${component.name ?? component.id}" plots y from "${column}", an uncast SQL aggregate in query "${queryMatch[1]}". Many drivers return numeric aggregates as STRINGS (BigQuery INT64 from COUNT(*) especially), and a Chart given string y values renders blank with no error. Cast in SQL (CAST(... AS FLOAT64) / ::float) or coerce in the binding (y: Number(r.${column})).`);
    }
  }
  return warnings;
}
function lintServerSidePaginationRace(pages, queries) {
  const errors = [];
  const queryByName = /* @__PURE__ */ new Map();
  for (const query of queries)
    if (query.name)
      queryByName.set(query.name, query);
  const propValue = (properties, key2) => {
    const entry = properties?.[key2];
    return entry && typeof entry === "object" && "value" in entry ? entry.value : entry;
  };
  const isTrue2 = (value) => value === true || typeof value === "string" && value.replace(/\s+/g, "").toLowerCase() === "{{true}}";
  const runsOnPageLoad = (options) => {
    const opts = options;
    return !!opts && (opts.runOnPageLoad === true || opts.runOnPageLoad === "{{true}}");
  };
  const referencedQueryNames = (dataBinding) => {
    if (typeof dataBinding !== "string")
      return [];
    const names = /* @__PURE__ */ new Set();
    for (const match of dataBinding.matchAll(/queries\.([A-Za-z_$][\w$]*)/g))
      names.add(match[1]);
    return [...names];
  };
  for (const page of pages) {
    for (const component of page.components) {
      if (component.type !== "Table" || !component.name)
        continue;
      const properties = component.properties;
      if (!isTrue2(propValue(properties, "serverSidePagination")))
        continue;
      for (const queryName of referencedQueryNames(propValue(properties, "data"))) {
        const query = queryByName.get(queryName);
        if (!query)
          continue;
        if (runsOnPageLoad(query.options) && containsNamedBinding(query.options, "components", component.name)) {
          errors.push(`Table "${component.name}" uses server-side pagination and its data query "${queryName}" runs on page load while referencing components.${component.name}.* in its SQL. On first load the table is not registered yet, so those bindings resolve to "undefined" and the query fails (e.g. column "undefined" does not exist) \u2014 the table then shows "No data" even though the record count is non-zero. For a bounded result set, prefer client-side pagination: set serverSidePagination:false, bind the table data to the full query, and drop the separate count query. If server-side pagination is genuinely needed, set the data query's runOnPageLoad:false and drive it from the table's onPageChanged/onSearch events so it runs after the table mounts.`);
        }
      }
    }
  }
  return errors;
}
function pagesUsingQuery(summary, name, planPages) {
  if (!summary)
    return [];
  const query = (summary.queries ?? []).find((q) => q.name === name);
  const reads = new RegExp(`queries\\??\\.${name.replace(/[$]/g, "\\$&")}\\b`);
  return (summary.pages ?? []).filter((page) => {
    if (!page.name || planPages.has(page.name))
      return false;
    const ids = new Set(page.components.map((component) => component.id));
    return page.components.some((component) => reads.test(JSON.stringify([component.properties ?? {}, component.styles ?? {}]))) || !!query && (summary.events ?? []).some((event) => !!event.sourceId && (ids.has(event.sourceId) || event.sourceId === page.id) && JSON.stringify(event.event ?? {}).includes(`"${query.id}"`));
  }).map((page) => page.name);
}
function lintPlannedApp(spec, existingSummary, options = {}) {
  const errors = [];
  const warnings = [];
  const checked = [];
  const tables = spec.tables ?? [];
  if (tables.length) {
    checked.push("ToolJet DB table names, columns, foreign keys, reserved names, and dependency order");
    errors.push(...validateTableBatch(tables));
  }
  const seedData = spec.seedData ?? [];
  const seedRows = seedData.reduce((total, seed) => total + seed.rows.length, 0);
  if (seedData.length) {
    checked.push("seed batches have non-empty rows");
    for (const [batchIndex, seed] of seedData.entries()) {
      if (!seed.rows.length)
        errors.push(`Seed data for table "${seed.tableName}" has no rows.`);
      const plannedTable = tables.find((table) => table.tableName.toLowerCase() === seed.tableName.toLowerCase());
      if (plannedTable) {
        errors.push(...invalidPlannedGeneratedPrimaryKeySeeds(plannedTable.columns, seed.rows).map((error) => `Seed data for planned table "${seed.tableName}" (batch ${batchIndex + 1}): ${error}`));
      }
      const columns = plannedTable?.columns ?? [];
      for (const column of columns) {
        if (!/^jsonb?$/i.test(String(column.type ?? "")))
          continue;
        const bad = seed.rows.flatMap((row, index) => {
          const value = row[column.name];
          return value === void 0 || value === null || typeof value === "object" ? [] : [index + 1];
        });
        if (bad.length) {
          errors.push(`Seed data for table "${seed.tableName}": column "${column.name}" is jsonb, so each value must be an object or an array (or null), not ${typeof seed.rows[bad[0] - 1][column.name]}; row(s) ${bad.slice(0, 8).join(", ")}. Store a list as ["a","b"], or make the column string if it holds text.`);
        }
      }
    }
    const rowsByTable = /* @__PURE__ */ new Map();
    for (const seed of seedData)
      rowsByTable.set(seed.tableName, [...rowsByTable.get(seed.tableName) ?? [], ...seed.rows]);
    for (const [tableName, rows] of rowsByTable)
      warnings.push(...lintUniformSeedMetrics(tableName, rows));
  }
  const queryRefs = /* @__PURE__ */ new Map();
  const queryIds = /* @__PURE__ */ new Map();
  const existingQueries = existingSummary?.queries ?? [];
  const existingQueryNames = /* @__PURE__ */ new Set();
  for (const query of existingQueries) {
    const target = { id: query.id, name: query.name ?? query.id };
    queryRefs.set(query.id, target);
    queryIds.set(query.id, target);
    if (query.name) {
      if (existingQueryNames.has(query.name))
        errors.push(`Existing app has duplicate query name "${query.name}".`);
      existingQueryNames.add(query.name);
      queryRefs.set(query.name, target);
    }
  }
  const plannedQueries = (spec.queries ?? []).map((query, index) => {
    const ref = query.clientRef ?? query.name;
    const id = `planned-query:${index}:${ref}`;
    if (existingQueryNames.has(query.name)) {
      const users = pagesUsingQuery(existingSummary, query.name, new Set((spec.pages ?? []).map((page) => page.name)));
      errors.push(`App already has a query named "${query.name}"` + (users.length ? `, which page${users.length > 1 ? "s" : ""} ${users.map((u) => `"${u}"`).join(", ")} also read${users.length > 1 ? "" : "s"} or run${users.length > 1 ? "" : "s"}. To use it as it is, refer to it by name here without defining it. To change it for every page that reads it, mark this definition update: true.` : ". To use it as it is, refer to it by name without defining it in this plan; to change it, mark this definition update: true."));
    }
    registerRef(queryRefs, ref, { id, name: query.name }, "query", errors);
    if (ref !== query.name)
      registerRef(queryRefs, query.name, { id, name: query.name }, "query", errors);
    queryIds.set(id, { id, name: query.name });
    if (!query.kind) {
      errors.push(`Query "${query.name}" has no resolved datasource kind; pass kind or a resolvable datasource_id + version_id.`);
    }
    const prepared = prepareQueryOptionsForWrite(query.kind, query.options, `Query "${query.name}"`);
    const options2 = prepared.options;
    errors.push(...prepared.errors);
    warnings.push(...prepared.warnings);
    return {
      id,
      name: query.name,
      kind: query.kind,
      data_source_id: query.datasourceId,
      options: options2
    };
  });
  const queries = [...existingQueries, ...plannedQueries];
  if (plannedQueries.length)
    checked.push("datasource query option contracts and duplicate logical query references");
  {
    const loadOrder = lintRunjsLoadOrder(spec);
    errors.push(...loadOrder.errors);
    errors.push(...lintCrossPageComponentReads(spec));
    warnings.push(...loadOrder.warnings);
  }
  const pageRefs = /* @__PURE__ */ new Map();
  const componentRefs = /* @__PURE__ */ new Map();
  const pages = (existingSummary?.pages ?? []).map((page) => ({
    ...page,
    components: page.components.map((component) => ({ ...component }))
  }));
  const componentNameCounts = /* @__PURE__ */ new Map();
  for (const page of pages) {
    bindRef(pageRefs, page.id, { id: page.id, name: page.name ?? page.id });
    if (page.name)
      bindRef(pageRefs, page.name, { id: page.id, name: page.name });
    if (page.handle)
      bindRef(pageRefs, page.handle, { id: page.id, name: page.name ?? page.handle });
    for (const component of page.components) {
      const target = { id: component.id, name: component.name ?? component.id, type: component.type };
      bindRef(componentRefs, component.id, target);
      if (component.name)
        componentNameCounts.set(component.name, (componentNameCounts.get(component.name) ?? 0) + 1);
    }
  }
  for (const page of pages) {
    for (const component of page.components) {
      if (component.name && componentNameCounts.get(component.name) === 1) {
        bindRef(componentRefs, component.name, { id: component.id, name: component.name, type: component.type });
      }
    }
  }
  let componentCount = 0;
  const currency = plannedCurrency((spec.pages ?? []).flatMap((page) => page.components ?? []));
  (spec.pages ?? []).forEach((plannedPage, pageIndex) => {
    const pageRef = plannedPage.clientRef ?? plannedPage.name;
    const existingPage = matchPlannedPage(pages, plannedPage.name, new Set((spec.pages ?? []).map((page) => page.name)));
    const pageId = existingPage?.id ?? `planned-page:${pageIndex}:${pageRef}`;
    bindRef(pageRefs, pageRef, { id: pageId, name: plannedPage.name }, "page", errors);
    const iconError = pageIconError(plannedPage.icon);
    if (iconError)
      errors.push(`Page "${plannedPage.name}": ${iconError}`);
    const normalized = (plannedPage.components ?? []).map((component) => {
      const definition = normalizeComponentSpec(component, { stripUnknownKeys: true, currency });
      const geometry = normalizePlannedLayouts(definition.component);
      return { component: geometry.component, warnings: [...definition.warnings, ...geometry.warnings] };
    });
    warnings.push(...normalized.flatMap((item) => item.warnings));
    const materialized = materializeRequiredDefaultChildren(normalized.map((item) => item.component));
    warnings.push(...materialized.warnings);
    const polished = polishFlexRows(materialized.components);
    warnings.push(...polished.warnings.map((message) => `Page "${plannedPage.name}": ${message}`));
    const expansion = { components: polished.components };
    const componentLint = lintComponents(expansion.components, {
      ...options,
      flexContainerIds: (existingPage?.components ?? []).filter((component) => component.type === "FlexContainer").map((component) => component.id)
    });
    errors.push(...componentLint.errors.map((message) => `Page "${plannedPage.name}": ${message}`));
    errors.push(...lintQueryFedCharts(expansion.components, spec.queries ?? []).map((message) => `Page "${plannedPage.name}": ${message}`));
    warnings.push(...componentLint.warnings.map((message) => `Page "${plannedPage.name}": ${message}`));
    warnings.push(...lintPageArchetype(plannedPage.archetype, expansion.components).map((message) => `Page "${plannedPage.name}": ${message}`));
    const references = indexComponentReferences(expansion.components, existingPage?.components);
    errors.push(...references.errors.map((message) => `Page "${plannedPage.name}": ${message}`));
    const localRefs = /* @__PURE__ */ new Map();
    const componentEntries = references.components.map((component, componentIndex) => {
      const ref = componentRef(component);
      const id = `planned-component:${pageIndex}:${componentIndex}:${ref}`;
      if ((existingPage?.components ?? []).some((candidate) => candidate.name === component.name)) {
        errors.push(`Page "${plannedPage.name}" already has a component named "${component.name}".`);
      }
      if (localRefs.has(ref))
        errors.push(`Page "${plannedPage.name}" has duplicate component ref "${ref}".`);
      else
        localRefs.set(ref, id);
      registerRef(componentRefs, ref, { id, name: component.name, type: component.type }, "component", errors);
      componentCount += 1;
      return { component, id, originalParentRef: expansion.components[componentIndex].parentRef };
    });
    const plannedComponents = componentEntries.map(({ component, id, originalParentRef }) => {
      let parent;
      if (component.parentRef) {
        parent = localRefs.get(component.parentRef);
        if (!parent) {
          errors.push(`Page "${plannedPage.name}" component "${component.name}" has unknown parent_ref "${component.parentRef}".`);
        }
      } else if (component.parent) {
        if (!originalParentRef)
          warnings.push(`Page "${plannedPage.name}" component "${component.name}" uses persisted parent id "${component.parent}"; its parent relationship cannot be verified in a pre-write plan. Prefer parent_ref.`);
        parent = component.parent;
      }
      if (parent)
        parent = encodeComponentParent(parent, component.slotName);
      return {
        id,
        name: component.name,
        type: component.type,
        properties: component.properties,
        styles: component.styles,
        validation: component.validation,
        others: component.others,
        layouts: component.layouts ?? (component.layout ? { desktop: component.layout, mobile: component.layout } : void 0),
        parent,
        ...component.slotName && component.slotName !== "body" ? { slot_name: component.slotName } : {}
      };
    });
    const onPage = existingPage?.components ?? [];
    const pageIds = new Set(onPage.map((component) => component.id));
    const ontoExisting = componentEntries.filter(({ component }) => component.parent && pageIds.has(component.parent)).map(({ component, id }) => ({ id, name: component.name, type: component.type, parent: component.parent, slotName: component.slotName }));
    if (ontoExisting.length) {
      errors.push(...introducedLintFindings(lintComponentSlots(onPage), lintComponentSlots([...onPage, ...ontoExisting]), slotFindingKey).map((message) => `Page "${plannedPage.name}": ${message}`));
    }
    const pageSummary = existingPage ?? {
      id: pageId,
      name: plannedPage.name,
      handle: plannedPage.name === "Home" ? "home" : slug(plannedPage.name),
      icon: plannedPage.icon,
      components: []
    };
    pageSummary.name = plannedPage.name;
    pageSummary.icon = plannedPage.icon;
    if (plannedPage.hidden !== void 0)
      pageSummary.hidden = plannedPage.hidden;
    pageSummary.components.push(...plannedComponents);
    if (!existingPage)
      pages.push(pageSummary);
  });
  if (pages.length)
    checked.push("page icons, component contracts, bindings, rendered geometry, modal sizing, and nested refs");
  errors.push(...lintServerSidePaginationRace(pages, queries));
  warnings.push(...lintChartNumericBindings(pages, queries));
  const eventSpecs = [];
  const scanners = new Set((spec.pages ?? []).flatMap((p) => (p.components ?? []).filter((c) => c.type === "QrScanner").flatMap((c) => [c.clientRef, c.name].filter(Boolean))));
  (spec.events ?? []).forEach((event, index) => {
    if (event.sourceType === "component" && event.trigger === "onDetect" && scanners.has(String(event.sourceRef)) && !event.action?.debounce) {
      errors.push(`Event[${index}] (QrScanner "${event.sourceRef}" onDetect): add debounce: "300" to the action. The scanner runs onDetect before it sets lastDetectedValue, so an undelayed action reads the previous scan (nothing on the first).`);
    }
    const source = sourceMap(event.sourceType, componentRefs, queryRefs, pageRefs).get(event.sourceRef);
    if (!source)
      errors.push(`Event[${index}] has unknown ${event.sourceType} source_ref "${event.sourceRef}".`);
    eventSpecs.push({
      sourceId: source?.id ?? `missing-source:${event.sourceRef}`,
      sourceType: event.sourceType,
      ref: event.ref,
      trigger: event.trigger,
      action: resolveAction(event.action, queryRefs, pageRefs, componentRefs, errors, `Event[${index}]`),
      name: event.name
    });
  });
  if ((spec.lifecycles ?? []).length) {
    const lifecycleSpecs = (spec.lifecycles ?? []).flatMap((lifecycle, index) => {
      const source = queryRefs.get(lifecycle.queryRef);
      if (!source) {
        errors.push(`Lifecycle[${index}] has unknown query_ref "${lifecycle.queryRef}".`);
        return [];
      }
      return [{
        queryId: source.id,
        refreshQueryIds: resolveRefs(lifecycle.refreshQueryRefs, queryRefs, errors, `Lifecycle[${index}] refresh query`),
        clearComponentIds: resolveRefs(lifecycle.clearComponentRefs, componentRefs, errors, `Lifecycle[${index}] clear component`),
        closeModalId: resolveRef2(lifecycle.closeModalRef, componentRefs, errors, `Lifecycle[${index}] modal`),
        successAlert: lifecycle.successAlert,
        failureAlert: lifecycle.failureAlert,
        beforeRefreshActions: lifecycle.beforeRefreshActions?.map((action, actionIndex) => resolveAction(action, queryRefs, pageRefs, componentRefs, errors, `Lifecycle[${index}] before refresh action[${actionIndex}]`)),
        successActions: lifecycle.successActions?.map((action, actionIndex) => resolveAction(action, queryRefs, pageRefs, componentRefs, errors, `Lifecycle[${index}] success action[${actionIndex}]`)),
        failureActions: lifecycle.failureActions?.map((action, actionIndex) => resolveAction(action, queryRefs, pageRefs, componentRefs, errors, `Lifecycle[${index}] failure action[${actionIndex}]`))
      }];
    });
    try {
      const expanded = expandQueryLifecycles({ app_id: existingSummary?.app_id ?? "planned-app", pages, queries, events: existingSummary?.events ?? [] }, lifecycleSpecs);
      eventSpecs.push(...expanded.events);
      warnings.push(...expanded.warnings);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const summary = {
    app_id: existingSummary?.app_id ?? "planned-app",
    name: existingSummary?.name ?? "Planned app",
    version_id: existingSummary?.version_id ?? "planned-version",
    pages,
    queries,
    events: [
      ...existingSummary?.events ?? [],
      ...eventSpecs.map((event, index) => ({
        id: `planned-event:${index}`,
        name: event.name,
        sourceId: event.sourceId,
        target: event.sourceType,
        event: { eventId: event.trigger, ...event.ref ? { ref: event.ref } : {}, ...event.action }
      }))
    ]
  };
  if (eventSpecs.length) {
    checked.push("event/lifecycle sources, triggers, action ids, and logical targets");
    const eventValidation = validateEvents(
      { ...summary, events: existingSummary?.events ?? [] },
      eventSpecs,
      // apply_app_phase moves a saved page switch behind the handlers a plan adds (navigationReorders).
      { navigationMovedLast: true }
    );
    errors.push(...eventValidation.errors);
    warnings.push(...eventValidation.warnings);
  }
  const structure = validateAppStructure(summary, options);
  const forward = splitForwardComponentRefs(structure.errors, existingQueryNames);
  errors.push(...forward.errors);
  warnings.push(...structure.warnings, ...forward.notes);
  const deduped = dropUnprefixedDuplicates(errors);
  return {
    ok: deduped.length === 0,
    errors: deduped,
    warnings: dropUnprefixedDuplicates(warnings),
    checked,
    not_checked: [
      "server acceptance of writes or external datasource connectivity",
      "query execution results and mutation side effects",
      "browser event delivery, dynamic bindings, and visual rendering"
    ],
    counts: {
      tables: tables.length,
      seed_rows: seedRows,
      pages: spec.pages?.length ?? 0,
      components: componentCount,
      queries: plannedQueries.length,
      events: eventSpecs.length,
      lifecycles: spec.lifecycles?.length ?? 0
    }
  };
}
function splitForwardComponentRefs(structureErrors, existingQueryNames) {
  const errors = [];
  const missing = /* @__PURE__ */ new Map();
  for (const error of structureErrors) {
    const m = error.match(/^Query "([^"]+)" references components\.([^,]+), but no component is named /) ?? error.match(/^RunJS query "([^"]+)" references components\["([^"]+)"\], but no component is named /);
    if (m && existingQueryNames.has(m[1])) {
      const names = missing.get(m[1]) ?? [];
      if (!names.includes(m[2]))
        names.push(m[2]);
      missing.set(m[1], names);
    } else {
      errors.push(error);
    }
  }
  const notes = [...missing].map(([query, names]) => `Query "${query}" reads ${names.map((n) => `components.${n}`).join(", ")}, which no page has yet. Build them on a later page with that exact name, or the query reads undefined.`);
  return { errors, notes };
}
function bindRef(map, ref, value, type, errors) {
  const existing = map.get(ref);
  if (!existing || existing.id === value.id)
    map.set(ref, value);
  else if (type && errors)
    errors.push(`Duplicate ${type} client_ref/name "${ref}" in planned app.`);
}
function registerRef(map, ref, value, type, errors) {
  if (map.has(ref))
    errors.push(`Duplicate ${type} client_ref/name "${ref}" in planned app.`);
  else
    map.set(ref, value);
}
function sourceMap(sourceType, components, queries, pages) {
  if (sourceType === "data_query")
    return queries;
  if (sourceType === "page")
    return pages;
  return components;
}
function resolveAction(raw, queries, pages, components, errors, label2) {
  const { target_ref: explicitRef, ...action } = raw;
  const targetRef = explicitRef ?? (action.actionId === "run-query" ? action.queryId ?? action.queryName : void 0);
  if (Object.values(action).some((value) => typeof value === "string" && /^planned-(query|page|component):/.test(value))) {
    errors.push(`${label2}: synthetic planned ids cannot be saved. Use action.target_ref with the logical client_ref or name.`);
    return action;
  }
  if (targetRef === void 0)
    return action;
  if (typeof targetRef !== "string") {
    errors.push(`${label2} target_ref must be a string.`);
    return action;
  }
  const actionId = action.actionId;
  const target = actionId === "run-query" ? queries.get(targetRef) : actionId === "switch-page" ? pages.get(targetRef) : ["show-modal", "close-modal", "control-component", "set-table-page", "scroll-component-into-view"].includes(String(actionId)) ? components.get(targetRef) : void 0;
  if (!target) {
    errors.push(`${label2} action "${String(actionId)}" has unknown or unsupported target_ref "${targetRef}".`);
    return action;
  }
  if (actionId === "run-query")
    return { ...action, queryId: target.id, queryName: target.name };
  if (actionId === "switch-page")
    return { ...action, pageId: target.id };
  if (actionId === "show-modal" || actionId === "close-modal")
    return { ...action, modal: target.id };
  if (actionId === "control-component" || actionId === "scroll-component-into-view") {
    return { ...action, componentId: target.id };
  }
  if (actionId === "set-table-page")
    return { ...action, table: target.id };
  return action;
}
function resolveRefs(refs, map, errors, label2) {
  return refs?.flatMap((ref) => {
    const value = map.get(ref);
    if (!value) {
      errors.push(`${label2} ref "${ref}" does not exist.`);
      return [];
    }
    return [value.id];
  });
}
function resolveRef2(ref, map, errors, label2) {
  if (!ref)
    return void 0;
  const value = map.get(ref);
  if (!value) {
    errors.push(`${label2} ref "${ref}" does not exist.`);
    return void 0;
  }
  return value.id;
}
function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "page";
}
function unique2(values) {
  return [...new Set(values)];
}
function dropUnprefixedDuplicates(values) {
  const distinct = unique2(values);
  const stripped = new Set(distinct.map((value) => value.replace(/^Page "[^"]*": /, "")).filter((value, i) => value !== distinct[i]));
  return distinct.filter((value) => value.startsWith('Page "') || !stripped.has(value));
}
export {
  prepareQueryOptionsForWrite as a,
  persistedEventSpecs as b,
  normalizePlannedLayouts as c,
  materializeRequiredDefaultChildren as d,
  expandQueryLifecycles as e,
  polishFlexRows as f,
  getRequestListener as g,
  containsExactValue as h,
  containsNamedBinding as i,
  persistedEventIds as j,
  lintPlannedApp as l,
  matchPlannedPage as m,
  navigationReorders as n,
  pagesUsingQuery as p,
  require_ipaddr as r,
  validateEvents as v
};
