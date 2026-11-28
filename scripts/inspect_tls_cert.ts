import tls from 'tls';
import net from 'net';

// PostgreSQL SSL handshake sends an SSLRequest packet: [0, 0, 0, 8, 4, 210, 22, 47]
// then server replies 'S' to indicate SSL is supported, then standard TLS handshake starts.

const socket = net.connect({ host: 'aws-0-ap-northeast-1.pooler.supabase.com', port: 5432 }, () => {
  const sslRequest = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);
  socket.write(sslRequest);
  socket.once('data', (data) => {
    if (data[0] === 83) { // 'S' in ASCII
      console.log('Server accepted SSL request.');
      const tlsSocket = tls.connect({
        socket,
        servername: 'aws-0-ap-northeast-1.pooler.supabase.com',
        rejectUnauthorized: false
      }, () => {
        const cert = tlsSocket.getPeerCertificate(true);
        console.log('Peer Certificate Subject:', cert.subject);
        console.log('Peer Certificate Issuer:', cert.issuer);
        console.log('Valid from:', cert.valid_from);
        console.log('Valid to:', cert.valid_to);
        if (cert.issuerCertificate) {
          console.log('Issuer Certificate Subject:', cert.issuerCertificate.subject);
          console.log('Issuer Certificate Issuer:', cert.issuerCertificate.issuer);
        }
        tlsSocket.end();
      });
      tlsSocket.on('error', (err) => console.error('TLS socket error:', err.message));
    } else {
      console.log('Server rejected SSL request:', data.toString());
      socket.end();
    }
  });
});
socket.on('error', (err) => console.error('Net socket error:', err.message));
